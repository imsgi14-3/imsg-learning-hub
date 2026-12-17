var Auth = (function() {
    var currentRole = null;
    var currentUser = null;

    function getRole() { return currentRole; }
    function getUser() { return currentUser; }
    function isLoggedIn() { return currentUser !== null; }

    function loginAs(role, user) {
        currentRole = role;
        currentUser = user;
        localStorage.setItem("learningHub_user", JSON.stringify({ role: role, user: user }));
    }

    function logout() {
        currentRole = null;
        currentUser = null;
        localStorage.removeItem("learningHub_user");
        // Best-effort: drop the Firebase Auth session too, so a logged-out
        // browser stops satisfying the Firestore security rules.
        try {
            if (typeof fbAuth !== "undefined" && fbAuth) fbAuth.signOut().catch(function() {});
        } catch(e) {}
    }

    function restoreSession() {
        var saved = localStorage.getItem("learningHub_user");
        if (saved) {
            try {
                var parsed = JSON.parse(saved);
                currentRole = parsed.role;
                currentUser = parsed.user;
            } catch(e) { logout(); }
        }
    }

    // noCreate: sign-in only. The login page's retry path uses this so a
    // mistyped or unknown ID can never mint a Firebase Auth account —
    // accounts are created by provisionAccount (staff flows) or by the
    // normal path below when a known local account has none yet.
    function loginFirebaseAuth(email, password, onSuccess, noCreate) {
        if (typeof fbAuth === "undefined" || !fbAuth) { onSuccess(); return; }
        var strongPassword = password + "!Aa1";
        fbAuth.signInWithEmailAndPassword(email, password)
            .then(function() { onSuccess(); })
            .catch(function() {
                fbAuth.signInWithEmailAndPassword(email, strongPassword)
                    .then(function() { onSuccess(); })
                    .catch(function() {
                        if (noCreate) { onSuccess(); return; }
                        fbAuth.createUserWithEmailAndPassword(email, strongPassword)
                            .then(function() {
                                fbAuth.signOut().then(function() {
                                    fbAuth.signInWithEmailAndPassword(email, strongPassword)
                                        .then(function() { onSuccess(); })
                                        .catch(function() { onSuccess(); });
                                });
                            })
                            .catch(function() { onSuccess(); });
                    });
            });
    }

    // Plan A: Firestore is only read AFTER authentication succeeds. Login
    // renders immediately from local data; when the role-scoped pull lands we
    // re-render once so fresh devices show server data without a reload. A
    // slow or unreachable backend just skips the re-render — login never
    // blocks on it.
    function withPostLoginData() {
        if (typeof loadFromFirestore !== "function") return;
        loadFromFirestore(function() {
            if (typeof UI === "undefined" || !UI.showDashboard) return;
            var loginPage = document.getElementById("loginPage");
            if (loginPage && loginPage.style.display !== "none") return;
            var quiz = document.getElementById("quiz");
            if (quiz && quiz.style.display && quiz.style.display !== "none") return;
            var result = document.getElementById("result");
            if (result && result.style.display && result.style.display !== "none") return;
            UI.showDashboard();
        });
    }

    // Plan A: account lookups verify against the local cache first. When an
    // ID isn't found (new device, or the account was created on another
    // device), fetch just that one account document (rate-limited — see
    // pullAccountForLogin) and re-run the login. Returns true when the retry
    // is in flight (caller should return), false when the caller should show
    // its normal not-found message.
    //
    // The security rules only allow that document read for a signed-in
    // session, so Firebase Auth runs first (sign-in only — never create).
    // A denied read therefore means the typed password does not match the
    // auth password; before the rules are deployed this path behaves exactly
    // as it always did.
    function retryLoginWithFetch(scope, id, e, loginMsg, password, notFoundMsg) {
        if (typeof pullAccountForLogin !== "function") return false;
        var email = String(id).toLowerCase() + "@imsg.edu.pk";
        loginMsg.style.display = "block";
        loginMsg.textContent = "Checking account...";
        loginFirebaseAuth(email, password, function() {
            if (!pullAccountForLogin(scope, id, function(status) {
                if (status === "denied") {
                    loginMsg.style.display = "block";
                    loginMsg.textContent = "Incorrect password.";
                    return;
                }
                if (status === "error") {
                    loginMsg.style.display = "block";
                    loginMsg.textContent = "Could not reach the server. Please try again.";
                    return;
                }
                if (status === "missing") {
                    loginMsg.style.display = "block";
                    loginMsg.textContent = notFoundMsg || "Account not found.";
                    return;
                }
                handleLogin(e);
            })) {
                // Rate-limited before the fetch could start: same outcome
                // as the caller's own not-found message.
                loginMsg.style.display = "block";
                loginMsg.textContent = notFoundMsg || "Account not found.";
            }
        }, true);
        return true;
    }

    // Creates the Firebase Auth account for a profile that has none yet.
    // Runs on a throwaway named app instance so createUser — which signs
    // its own instance in — never disturbs the signed-in staff session on
    // the main instance (the bug the old student-add flow had), and
    // Persistence.NONE keeps the new session off localStorage. Best-effort:
    // the profile works without it and the login-time chain retries
    // creation; an email that already exists is a silent no-op. onDone
    // always fires so bulk imports can provision sequentially.
    var provisionSeq = 0;
    function provisionAccount(email, strongPassword, onDone) {
        var finish = function() { if (typeof onDone === "function") onDone(); };
        if (typeof firebase === "undefined" || !firebase.initializeApp ||
            typeof firebaseConfig === "undefined" || !firebaseConfig ||
            !email || !strongPassword) { finish(); return; }
        var app = null;
        try {
            app = firebase.initializeApp(firebaseConfig, "provision-" + (++provisionSeq) + "-" + Date.now());
            var auth = app.auth();
            var clean = function() {
                var remove = function() { try { if (app) app.delete(); } catch(e2) {} finish(); };
                try { auth.signOut().then(remove, remove); } catch(e1) { remove(); }
            };
            var create = function() {
                try {
                    auth.createUserWithEmailAndPassword(email, strongPassword).then(clean, clean);
                } catch(e1) { clean(); }
            };
            if (auth.setPersistence && firebase.auth.Auth && firebase.auth.Auth.Persistence) {
                try {
                    auth.setPersistence(firebase.auth.Auth.Persistence.NONE).then(create, create);
                } catch(e1) { create(); }
            } else { create(); }
        } catch(e) {
            try { if (app) app.delete(); } catch(e2) {}
            finish();
        }
    }

    // Best-effort Firebase Auth password change for a credential reset.
    // Same throwaway-instance approach as provisionAccount: it never
    // disturbs the signed-in staff session on the main app instance, and
    // Persistence.NONE keeps the temporary session off localStorage.
    // The stored password is tried in both forms the login flow accepts
    // (plain, then the "+!Aa1" strong form); a missing auth account is
    // created under the new password so a reset can never leave an
    // account nobody can sign into. onDone always fires with "updated",
    // "created" or "failed". The caller writes the profile document
    // either way, so a "failed" result must be shown to the user: that
    // account still needs the console runbook (delete the user, then
    // sign in once to recreate it under the new password).
    var resetSeq = 0;
    function updateAccountPassword(email, oldPassword, newPassword, onDone) {
        var finish = function(status) { if (typeof onDone === "function") onDone(status); };
        if (typeof firebase === "undefined" || !firebase.initializeApp ||
            typeof firebaseConfig === "undefined" || !firebaseConfig ||
            !email || !newPassword) { finish("failed"); return; }
        var app = null;
        try {
            app = firebase.initializeApp(firebaseConfig, "reset-" + (++resetSeq) + "-" + Date.now());
            var auth = app.auth();
            var newStrong = newPassword + "!Aa1";
            var clean = function(status) {
                var done = function() {
                    try { if (app) app.delete(); } catch(e2) {}
                    finish(status);
                };
                try { auth.signOut().then(done, done); } catch(e2) { done(); }
            };
            var create = function() {
                try {
                    auth.createUserWithEmailAndPassword(email, newStrong).then(
                        function() { clean("created"); },
                        function() { clean("failed"); });
                } catch(e1) { clean("failed"); }
            };
            // updatePassword is a firebase.User method in the compat SDK,
            // not a firebase.auth.Auth one — it hangs off currentUser.
            var change = function() {
                if (!auth.currentUser) { clean("failed"); return; }
                try {
                    auth.currentUser.updatePassword(newStrong).then(
                        function() { clean("updated"); },
                        function() { clean("failed"); });
                } catch(e1) { clean("failed"); }
            };
            var tryStrong = function() {
                try {
                    auth.signInWithEmailAndPassword(email, oldPassword + "!Aa1").then(change, create);
                } catch(e1) { clean("failed"); }
            };
            var start = function() {
                if (!oldPassword) { create(); return; }
                try {
                    auth.signInWithEmailAndPassword(email, oldPassword).then(change, tryStrong);
                } catch(e1) { clean("failed"); }
            };
            if (auth.setPersistence && firebase.auth.Auth && firebase.auth.Auth.Persistence) {
                try {
                    auth.setPersistence(firebase.auth.Auth.Persistence.NONE).then(start, start);
                } catch(e1) { start(); }
            } else { start(); }
        } catch(e) {
            try { if (app) app.delete(); } catch(e2) {}
            finish("failed");
        }
    }

    function handleLogin(e) {
        e.preventDefault();
        var role = document.getElementById("roleSelect").value;
        var name = "", id = "", password = "";
        var loginMsg = document.getElementById("loginMsg");
        if (!loginMsg) {
            loginMsg = document.createElement("p");
            loginMsg.id = "loginMsg";
            loginMsg.style.cssText = "color:#ef4444;text-align:center;margin-top:10px;display:none;";
            var form = document.getElementById("loginForm");
            if (form) form.parentNode.insertBefore(loginMsg, form.nextSibling);
        }
        loginMsg.style.display = "none";

        if (role === "student") {
            id = document.getElementById("studentId").value.trim();
            name = document.getElementById("studentName").value.trim();
            password = document.getElementById("studentPassword").value;
            if (!id || !password) { loginMsg.style.display = "block"; loginMsg.textContent = "Please enter Student ID and Password."; return; }
            var found = null;
            for (var i = 0; i < studentAccounts.length; i++) {
                if (studentAccounts[i].id === id) { found = studentAccounts[i]; break; }
            }
            if (!found) {
                if (retryLoginWithFetch("students", id, e, loginMsg, password, "Student ID not found. Contact admin to create your account.")) return;
                loginMsg.style.display = "block";
                loginMsg.textContent = "Student ID not found. Contact admin to create your account.";
                return;
            }
            if (found.password !== password) { loginMsg.style.display = "block"; loginMsg.textContent = "Incorrect password."; return; }
            var email = id.toLowerCase() + "@imsg.edu.pk";
            var loginSuccess = function() {
                name = name || found.name;
                currentUser = { id: found.id, name: found.name, role: "student", subject: null, childId: null, classId: found.classId, grade: found.grade };
                currentRole = "student";
                document.getElementById("loginPage").style.display = "none";
                document.getElementById("logoutBar").style.display = "flex";
                document.getElementById("homeBtn").style.display = "inline-block";
                var sb = document.getElementById("syncBtn"); if (sb) sb.style.display = "inline-block";
                document.getElementById("loggedUser").textContent = found.name + " (Student)";
                dashboardsHide();
                document.getElementById("studentDashboard").style.display = "block";
                document.getElementById("studentDisplayName").textContent = found.name;
                showStudentTab("practice");
                if ((location.hash || "").indexOf("#dashboard") !== 0) history.pushState({ page: "dashboard" }, "", "#dashboard");
            };
            loginFirebaseAuth(email, password, function() { loginSuccess(); withPostLoginData(); });
        } else if (role === "teacher") {
            id = document.getElementById("teacherId").value.trim().toLowerCase();
            password = document.getElementById("teacherPassword").value;
            if (!id || !password) { loginMsg.style.display = "block"; loginMsg.textContent = "Please enter Teacher ID and Password."; return; }
            console.log("Teacher login attempt, id:", id, "teachers count:", teachers.length, "teacher ids:", teachers.map(function(t) { return t.id; }));
            var teacher = null;
            for (var i = 0; i < teachers.length; i++) {
                if (teachers[i].id === id) { teacher = teachers[i]; break; }
            }
            if (!teacher) {
                if (retryLoginWithFetch("teachers", id, e, loginMsg, password, "Teacher ID not found.")) return;
                loginMsg.style.display = "block";
                loginMsg.textContent = "Teacher ID not found.";
                console.warn("Teacher not found:", id, "available:", teachers.map(function(t) { return t.id; }));
                return;
            }
            if (teacher.password !== password) { loginMsg.style.display = "block"; loginMsg.textContent = "Incorrect password."; return; }
            var tClasses = teacher.classes || (teacher.classId ? [teacher.classId] : []);
            var tSubjects = teacher.subjects || (teacher.subject ? [teacher.subject] : []);
            var classSubjects = teacher.classSubjects || {};
            var email = id.toLowerCase() + "@imsg.edu.pk";
            var loginSuccess = function() {
                currentUser = { id: teacher.id, name: teacher.name, role: "teacher", subject: tSubjects[0] || "", subjects: tSubjects, classes: tClasses, classId: tClasses[0] || "", classSubjects: classSubjects, childId: null, isClassTeacher: teacher.isClassTeacher === true, classTeacherOf: teacher.classTeacherOf || [] };
                currentRole = "teacher";
                document.getElementById("loginPage").style.display = "none";
                document.getElementById("logoutBar").style.display = "flex";
                document.getElementById("homeBtn").style.display = "inline-block";
                var sb = document.getElementById("syncBtn"); if (sb) sb.style.display = "inline-block";
                document.getElementById("loggedUser").textContent = teacher.name + " (Teacher)";
                dashboardsHide();
                document.getElementById("teacherDashboard").style.display = "block";
                showTeacherTab("classes");
                if ((location.hash || "").indexOf("#dashboard") !== 0) history.pushState({ page: "dashboard" }, "", "#dashboard");
            };
            loginFirebaseAuth(email, password, function() { loginSuccess(); withPostLoginData(); });
        } else if (role === "classteacher") {
            id = document.getElementById("teacherId").value.trim().toLowerCase();
            password = document.getElementById("teacherPassword").value;
            if (!id || !password) { loginMsg.style.display = "block"; loginMsg.textContent = "Please enter Teacher ID and Password."; return; }
            console.log("ClassTeacher login attempt, id:", id, "teachers count:", teachers.length);
            var teacher = null;
            for (var i = 0; i < teachers.length; i++) {
                if (teachers[i].id === id) { teacher = teachers[i]; break; }
            }
            if (!teacher) {
                if (retryLoginWithFetch("teachers", id, e, loginMsg, password, "Teacher ID not found.")) return;
                loginMsg.style.display = "block";
                loginMsg.textContent = "Teacher ID not found.";
                console.warn("ClassTeacher not found:", id, "available:", teachers.map(function(t) { return t.id; }));
                return;
            }
            if (teacher.password !== password) { loginMsg.style.display = "block"; loginMsg.textContent = "Incorrect password."; return; }
            var ctOf = teacher.classTeacherOf || (teacher.isClassTeacher && teacher.classId ? [teacher.classId] : []);
            var ctClassId = ctOf.length > 0 ? ctOf[0] : (teacher.classes || [teacher.classId || ""])[0];
            var tSubjects = teacher.subjects || (teacher.subject ? [teacher.subject] : []);
            var tClasses = teacher.classes || (teacher.classId ? [teacher.classId] : []);
            var classSubjects = teacher.classSubjects || {};
            var email = id.toLowerCase() + "@imsg.edu.pk";
            var loginSuccess = function() {
                currentUser = { id: teacher.id, name: teacher.name, role: "classteacher", subject: tSubjects[0] || "", subjects: tSubjects, classes: tClasses, classId: ctClassId, classSubjects: classSubjects, childId: null, isClassTeacher: true, classTeacherOf: ctOf };
                currentRole = "classteacher";
                document.getElementById("loginPage").style.display = "none";
                document.getElementById("logoutBar").style.display = "flex";
                document.getElementById("homeBtn").style.display = "inline-block";
                var sb = document.getElementById("syncBtn"); if (sb) sb.style.display = "inline-block";
                document.getElementById("loggedUser").textContent = teacher.name + " (Class Teacher)";
                dashboardsHide();
                document.getElementById("classTeacherDashboard").style.display = "block";
                showCTTab("overview");
                if ((location.hash || "").indexOf("#dashboard") !== 0) history.pushState({ page: "dashboard" }, "", "#dashboard");
            };
            loginFirebaseAuth(email, password, function() { loginSuccess(); withPostLoginData(); });
        } else if (role === "parent") {
            id = document.getElementById("childId").value.trim();
            password = document.getElementById("parentPassword").value;
            if (!id || !password) { loginMsg.style.display = "block"; loginMsg.textContent = "Please enter Child ID and Password."; return; }
            var childStudent = null;
            for (var i = 0; i < studentAccounts.length; i++) {
                if (studentAccounts[i].id === id) { childStudent = studentAccounts[i]; break; }
            }
            if (!childStudent) {
                if (retryLoginWithFetch("students", id, e, loginMsg, password, "Student account not found.")) return;
                loginMsg.style.display = "block";
                loginMsg.textContent = "Student account not found.";
                return;
            }
            if (childStudent.password !== password) { loginMsg.style.display = "block"; loginMsg.textContent = "Incorrect password."; return; }
            var email = id.toLowerCase() + "@imsg.edu.pk";
            var loginSuccess = function() {
                currentUser = { id: "PARENT-" + id, name: "Parent of " + childStudent.name, role: "parent", subject: null, childId: id, classId: childStudent.classId };
                currentRole = "parent";
                document.getElementById("loginPage").style.display = "none";
                document.getElementById("logoutBar").style.display = "flex";
                document.getElementById("homeBtn").style.display = "inline-block";
                document.getElementById("loggedUser").textContent = "Parent of " + childStudent.name;
                dashboardsHide();
                document.getElementById("parentDashboard").style.display = "block";
                showParentTab("progress");
                if ((location.hash || "").indexOf("#dashboard") !== 0) history.pushState({ page: "dashboard" }, "", "#dashboard");
            };
            loginFirebaseAuth(email, password, function() { loginSuccess(); withPostLoginData(); });
        } else if (role === "principal") {
            id = document.getElementById("principalId").value.trim().toLowerCase();
            password = document.getElementById("principalPassword").value;
            if (!id || !password) { loginMsg.style.display = "block"; loginMsg.textContent = "Please enter Admin ID and Password."; return; }
            if (id !== "admin-001") { loginMsg.style.display = "block"; loginMsg.textContent = "Invalid Admin ID."; return; }
            if (password !== principalAccount.password) { loginMsg.style.display = "block"; loginMsg.textContent = "Incorrect password."; return; }
            var email = id.toLowerCase() + "@imsg.edu.pk";
            var loginSuccess = function() {
                currentUser = { id: principalAccount.id, name: principalAccount.name, role: "principal", subject: null, childId: null, classId: null };
                currentRole = "principal";
                document.getElementById("loginPage").style.display = "none";
                document.getElementById("logoutBar").style.display = "flex";
                document.getElementById("homeBtn").style.display = "inline-block";
                var sb = document.getElementById("syncBtn"); if (sb) sb.style.display = "inline-block";
                document.getElementById("loggedUser").textContent = principalAccount.name + " (Admin)";
                dashboardsHide();
                document.getElementById("principalDashboard").style.display = "block";
                showPrincipalTab("school");
                if ((location.hash || "").indexOf("#dashboard") !== 0) history.pushState({ page: "dashboard" }, "", "#dashboard");
            };
            loginFirebaseAuth(email, password, function() { loginSuccess(); withPostLoginData(); });
        }
    }

    function handleLogout() {
        logout();
        document.getElementById("loginPage").style.display = "flex";
        document.getElementById("logoutBar").style.display = "none";
        document.getElementById("homeBtn").style.display = "none";
        dashboardsHide();
        history.pushState({ page: "login" }, "", "#login");
    }

    return {
        getRole: getRole,
        getUser: getUser,
        isLoggedIn: isLoggedIn,
        loginAs: loginAs,
        logout: logout,
        restoreSession: restoreSession,
        loginFirebaseAuth: loginFirebaseAuth,
        provisionAccount: provisionAccount,
        updateAccountPassword: updateAccountPassword,
        handleLogin: handleLogin,
        handleLogout: handleLogout
    };
})();
