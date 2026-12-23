var UI = (function() {
    function $(id) { return document.getElementById(id); }

    var MODE_LABELS = Analytics.MODE_LABELS;
    var MODE_COLORS = { practice: "#3b82f6", assignment: "#f59e0b", random: "#8b5cf6", quick: "#06b6d4", chapter: "#ef4444", fullbook: "#dc2626", weak: "#f97316", test: "#ef4444" };

    function dashboardsHide() {
        var ids = ["studentDashboard", "teacherDashboard", "classTeacherDashboard", "parentDashboard", "principalDashboard"];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el) el.style.display = "none";
        }
    }

    function showLogin() {
        $("loginPage").style.display = "flex";
        dashboardsHide();
        $("quiz").style.display = "none";
        $("result").style.display = "none";
        $("review").style.display = "none";
        $("logoutBar").style.display = "none";
        $("homeBtn").style.display = "none";
    }

    function updateLoginFields() {
        var role = $("roleSelect").value;
        var ids = ["studentFields", "teacherFields", "parentFields", "principalFields"];
        for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) el.style.display = "none"; }
        if (role === "student") $("studentFields").style.display = "block";
        else if (role === "teacher" || role === "classteacher") { $("teacherFields").style.display = "block"; }
        else if (role === "parent") $("parentFields").style.display = "block";
        else if (role === "principal") $("principalFields").style.display = "block";
    }

    function activateTab(containerSel, idx) {
        var btns = document.querySelectorAll(containerSel + " .tab-btn");
        for (var i = 0; i < btns.length; i++) {
            if (i === idx) btns[i].classList.add("active");
            else btns[i].classList.remove("active");
        }
    }

    function showStudentTab(tab) {
        var map = { practice: 0, assignments: 1, results: 2, progress: 3 };
        var ids = ["studentPracticeTab", "studentAssignmentsTab", "studentResultsTab", "studentProgressTab"];
        for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) el.style.display = "none"; }
        activateTab("#studentDashboard", map[tab]);
        if (tab === "practice") { $("studentPracticeTab").style.display = "block"; renderSubjects(); showSubjectList(); }
        else if (tab === "assignments") { $("studentAssignmentsTab").style.display = "block"; refreshAssignmentsFromFirestore(function() { refreshAttemptsFromFirestore(function() { renderStudentAssignments(); }); }); }
        else if (tab === "results") { $("studentResultsTab").style.display = "block"; renderStudentResults(); }
        else if (tab === "progress") { $("studentProgressTab").style.display = "block"; renderStudentProgress(); }
    }

    function renderStudentDashboard() {
        var user = Auth.getUser();
        if (!user) return;
        var sd = $("studentDisplayName");
        if (sd) sd.textContent = user.name;
        var lu = $("loggedUser");
        if (lu) lu.textContent = user.name + " (Student)";
    }

    function renderStudentAssignments() {
        var c = $("studentAssignmentsList");
        if (!c) return;
        var user = Auth.getUser();
        var sc = null;
        for (var i = 0; i < classes.length; i++) {
            if (user && user.classId === classes[i].id) { sc = classes[i]; break; }
        }
        if (!sc) { c.innerHTML = "<p>No class assigned.</p>"; return; }
        var my = [];
        for (var i = 0; i < assignments.length; i++) {
            if (assignments[i].classId === sc.id) my.push(assignments[i]);
        }
        if (my.length === 0) { c.innerHTML = "<p>No assignments yet.</p>"; return; }
        var studentId = user ? user.id : null;
        var h = '<table><thead><tr><th>Title</th><th>Subject</th><th>Due Date</th><th>Questions</th><th>Action</th></tr></thead><tbody>';
        for (var i = 0; i < my.length; i++) {
            var a = my[i];
            var state = getAssignmentState(a, studentId);
            var overdue = isAssignmentClosed(a);
            h += '<tr><td>' + a.title + '</td><td>' + a.subject + '</td><td>' + a.dueDate + (overdue ? ' <span class="badge badge-hard">Overdue</span>' : '') + '</td><td>' + a.questions.length + '</td>';
            if (state === "submitted") {
                var attempt = getAssignmentAttempt(a.id, studentId);
                var score = attempt ? (' (' + attempt.score + '/' + attempt.total + ' &bull; ' + attempt.percentage + '%)') : '';
                h += '<td><span class="badge badge-completed">&#10003; Submitted' + score + '</span></td>';
            } else if (state === "closed") {
                h += '<td><span class="badge badge-overdue">Due Date Passed</span></td>';
            } else {
                h += '<td><button onclick="startAssignmentQuiz(\'' + a.id + '\')" class="action-btn">Start Quiz</button></td>';
            }
            h += '</tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function renderStudentResults() {
        var c = $("studentResultsList");
        if (!c) return;
        var user = Auth.getUser();
        refreshAttemptsFromFirestore(function() {
            var my = [];
            for (var i = 0; i < allAttempts.length; i++) {
                if (allAttempts[i].studentId === user.id) my.push(allAttempts[i]);
            }
            if (my.length === 0) { c.innerHTML = '<div class="empty-state"><h4>No results yet</h4><p>Complete a quiz to see your results here.</p></div>'; return; }
            my.sort(function(a, b) { return new Date(b.timestamp) - new Date(a.timestamp); });
            var h = '<table class="history-table"><thead><tr><th>Date</th><th>Subject</th><th>Type</th><th>Score</th><th>%</th><th>Time</th></tr></thead><tbody>';
            for (var i = 0; i < my.length; i++) {
                var d = new Date(my[i].timestamp);
                var ts = my[i].timeSpent ? Math.floor(my[i].timeSpent / 60) + ":" + (my[i].timeSpent % 60 < 10 ? "0" : "") + (my[i].timeSpent % 60) : "-";
                var cls = my[i].percentage >= 70 ? "color:var(--success)" : my[i].percentage >= 50 ? "color:var(--accent)" : "color:var(--error)";
                var modeLabel = getAttemptTypeLabel(my[i]);
                var badge = my[i].mode === "assignment" ? ' <span class="badge badge-hard">Assignment</span>' : "";
                h += '<tr><td>' + d.toLocaleDateString() + '</td><td>' + my[i].subject + '</td><td>' + modeLabel + badge + '</td><td>' + my[i].score + '/' + my[i].total + '</td><td style="' + cls + ';font-weight:700;">' + my[i].percentage + '%</td><td>' + ts + '</td></tr>';
            }
            c.innerHTML = h + '</tbody></table>';
        });
    }

    function renderStudentProgress() {
        var c = $("studentProgressContent");
        if (!c) return;
        var user = Auth.getUser();
        var my = [];
        for (var i = 0; i < allAttempts.length; i++) {
            if (allAttempts[i].studentId === user.id) my.push(allAttempts[i]);
        }
        if (my.length === 0) { c.innerHTML = '<div class="empty-state"><h4>No progress data yet</h4><p>Complete a quiz to see your progress here.</p></div>'; return; }
        var avg = 0, best = 0, totalQ = 0;
        for (var i = 0; i < my.length; i++) { avg += my[i].percentage; if (my[i].percentage > best) best = my[i].percentage; totalQ += my[i].total; }
        avg = avg / my.length;
        var h = '<div class="analytics-grid">' +
            '<div class="analytics-card"><h4>Total Quizzes</h4><div class="analytics-value">' + my.length + '</div></div>' +
            '<div class="analytics-card"><h4>Average Score</h4><div class="analytics-value">' + avg.toFixed(0) + '%</div></div>' +
            '<div class="analytics-card"><h4>Best Score</h4><div class="analytics-value">' + best.toFixed(0) + '%</div></div>' +
            '<div class="analytics-card"><h4>Questions Done</h4><div class="analytics-value">' + totalQ + '</div></div>' +
            '</div>';
        var subs = {};
        for (var i = 0; i < my.length; i++) {
            var s = my[i].subject;
            if (!subs[s]) subs[s] = { n: 0, sum: 0 };
            subs[s].n++; subs[s].sum += my[i].percentage;
        }
        h += '<div class="panel-card"><h3>&#128202; Performance by Subject</h3>';
        for (var s in subs) {
            var pct = Math.round(subs[s].sum / subs[s].n);
            var cls = pct >= 70 ? "good" : pct >= 50 ? "avg" : "bad";
            h += renderBar(s, pct, cls);
        }
        h += '</div>';
        var topics = {};
        for (var i = 0; i < my.length; i++) {
            var tp = my[i].topicPerformance || {};
            for (var t in tp) {
                if (!topics[t]) topics[t] = { correct: 0, total: 0 };
                topics[t].correct += tp[t].correct;
                topics[t].total += tp[t].total;
            }
        }
        if (Object.keys(topics).length > 0) {
            h += '<div class="panel-card"><h3>&#128200; Performance by Topic</h3>';
            var sorted = [];
            for (var t in topics) sorted.push({ name: t, pct: Math.round(topics[t].correct / topics[t].total * 100), correct: topics[t].correct, total: topics[t].total });
            sorted.sort(function(a, b) { return b.pct - a.pct; });
            for (var i = 0; i < sorted.length; i++) {
                var cls = sorted[i].pct >= 70 ? "good" : sorted[i].pct >= 50 ? "avg" : "bad";
                h += renderBar(sorted[i].name + " (" + sorted[i].correct + "/" + sorted[i].total + ")", sorted[i].pct, cls);
            }
            h += '</div>';
        }
        var uid = user.id;
        var concepts = [];
        for (var key in conceptStats) {
            if (key.indexOf(uid + "_") === 0) {
                var cs = conceptStats[key];
                concepts.push({ name: cs.topic, subject: cs.subject, pct: Math.round(cs.correct / cs.total * 100), correct: cs.correct, total: cs.total });
            }
        }
        if (concepts.length > 0) {
            concepts.sort(function(a, b) { return a.pct - b.pct; });
            var strong = [];
            var weak = [];
            for (var i = 0; i < concepts.length; i++) {
                if (concepts[i].pct >= 70) strong.push(concepts[i]);
                else if (concepts[i].total >= 2 && concepts[i].pct < 60) weak.push(concepts[i]);
            }
            if (weak.length > 0) {
                h += '<div class="panel-card" style="border-left:4px solid var(--error);"><h3>&#9888; Weak Areas (Focus Here)</h3>';
                for (var i = 0; i < Math.min(5, weak.length); i++) {
                    h += renderBar(weak[i].name + " — " + weak[i].subject, weak[i].pct, "bad");
                }
                h += '</div>';
            }
            if (strong.length > 0) {
                h += '<div class="panel-card" style="border-left:4px solid var(--success);"><h3>&#9989; Strong Areas (Mastered)</h3>';
                for (var i = 0; i < Math.min(5, strong.length); i++) {
                    h += renderBar(strong[i].name + " — " + strong[i].subject, strong[i].pct, "good");
                }
                h += '</div>';
            }
        }
        h += '<div class="panel-card"><h3>&#128197; Recent Attempts</h3>';
        h += '<table class="history-table"><thead><tr><th>Date</th><th>Subject</th><th>Score</th><th>%</th><th>Time</th></tr></thead><tbody>';
        for (var i = my.length - 1; i >= Math.max(0, my.length - 10); i--) {
            var d = new Date(my[i].timestamp);
            var ts = my[i].timeSpent ? Math.floor(my[i].timeSpent / 60) + ":" + (my[i].timeSpent % 60 < 10 ? "0" : "") + (my[i].timeSpent % 60) : "-";
            h += '<tr><td>' + d.toLocaleDateString() + '</td><td>' + my[i].subject + '</td><td>' + my[i].score + '/' + my[i].total + '</td><td><strong>' + my[i].percentage + '%</strong></td><td>' + ts + '</td></tr>';
        }
        h += '</tbody></table></div>';
        c.innerHTML = h;
    }

    function renderBar(name, pct, cls) {
        var color = "var(--primary)";
        if (cls === "good") color = "var(--success)";
        else if (cls === "avg") color = "var(--accent)";
        else if (cls === "bad") color = "var(--error)";
        return '<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">' +
            '<div style="flex:0 0 120px;font-size:13px;text-align:right;">' + name + '</div>' +
            '<div style="flex:1;height:20px;background:var(--bg-tertiary,#e2e8f0);border-radius:10px;overflow:hidden;">' +
            '<div style="width:' + pct + '%;height:100%;background:' + color + ';border-radius:10px;transition:width 0.5s;"></div></div>' +
            '<div style="flex:0 0 40px;font-size:13px;font-weight:700;">' + pct + '%</div></div>';
    }

    function renderModeBarGraph(attempts, mode, modeLabel, color) {
        var studentAttempts = {};
        for (var i = 0; i < attempts.length; i++) {
            var a = attempts[i];
            var m = a.mode || "practice";
            if (m !== mode) continue;
            var sid = a.studentId;
            if (!studentAttempts[sid]) studentAttempts[sid] = 0;
            studentAttempts[sid]++;
        }
        var bars = [];
        for (var sid in studentAttempts) bars.push({ label: getStudentName(sid), value: studentAttempts[sid] });
        bars.sort(function(a, b) { return b.value - a.value; });
        if (bars.length === 0) return "";
        var maxVal = bars[0].value;
        var h = '<div class="chart-section"><h4>' + modeLabel + ' — Attempts per Student</h4><div class="bar-graph">';
        for (var i = 0; i < bars.length; i++) {
            var pct = maxVal > 0 ? (bars[i].value / maxVal * 100) : 0;
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label" title="' + bars[i].label + '">' + bars[i].label + '</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + pct + '%;background:' + color + ';"><span class="bar-graph-value">' + bars[i].value + '</span></div></div>';
            h += '</div>';
        }
        h += '</div></div>';
        return h;
    }

    function renderDonut(data, size) {
        size = size || 120;
        var total = 0;
        for (var i = 0; i < data.length; i++) total += data[i].value;
        if (total === 0) return "";
        var gradient = "";
        var angle = 0;
        for (var i = 0; i < data.length; i++) {
            var pct = (data[i].value / total) * 100;
            gradient += data[i].color + " " + angle + "% " + (angle + pct) + "%";
            angle += pct;
            if (i < data.length - 1) gradient += ", ";
        }
        return '<div class="donut-chart" style="width:' + size + 'px;height:' + size + 'px;background:conic-gradient(' + gradient + ');border-radius:50%;position:relative;">' +
            '<div style="position:absolute;top:25%;left:25%;width:50%;height:50%;background:var(--bg-card);border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;">' + total + '</div></div>';
    }

    function renderSubjects() {
        var container = $("subjectGrid");
        if (!container) return;
        var html = "";
        var keys = Object.keys(subjectsData).sort();
        for (var i = 0; i < keys.length; i++) {
            var s = keys[i];
            var d = subjectsData[s];
            var qCount = 0;
            for (var j = 0; j < questions.length; j++) {
                if (questions[j].subject === s) qCount++;
            }
            html += '<div class="quiz-mode-card" onclick="showSubjectChapters(\'' + s.replace(/'/g, "\\'") + '\')">';
            html += '<div class="mode-icon">' + d.icon + '</div>';
            html += '<div class="mode-title">' + s + '</div>';
            html += '<div class="mode-desc">' + qCount + ' questions &bull; ' + d.chapters.length + ' chapters</div></div>';
        }
        container.innerHTML = html || "<p>No subjects available</p>";
    }

    function showSubjectChapters(subject) {
        $("subjectListView").style.display = "none";
        $("chapterListView").style.display = "block";
        $("chapterSubjectTitle").textContent = subject;
        var sData = subjectsData[subject];
        var html = "";
        if (sData && sData.chapters) {
            var subjectQs = 0;
            for (var qi = 0; qi < questions.length; qi++) {
                if (questions[qi].subject === subject) subjectQs++;
            }
            html += '<div class="quiz-mode-card" onclick="launchSubjectFullBook(\'' + subject.replace(/'/g, "\\'") + '\')" style="border:1px solid var(--primary,#2563eb);">';
            html += '<div class="mode-title">&#128214; Full Book Test</div>';
            html += '<div class="mode-desc">All chapters &bull; up to 60 of ' + subjectQs + ' questions &bull; 80 min</div></div>';
            for (var i = 0; i < sData.chapters.length; i++) {
                var ch = sData.chapters[i];
                var qCount = 0;
                var topicSet = {};
                for (var j = 0; j < questions.length; j++) {
                    if (questions[j].subject === subject && questions[j].chapter == ch.num) {
                        qCount++;
                        if (questions[j].topic) topicSet[questions[j].topic] = true;
                    }
                }
                var topicCount = Object.keys(topicSet).length || (ch.topics ? ch.topics.length : 0);
                html += '<div class="quiz-mode-card" onclick="showChapterQuizOptions(' + ch.num + ', \'' + subject.replace(/'/g, "\\'") + '\')">';
                html += '<div class="mode-title">Chapter ' + ch.num + ': ' + ch.title + '</div>';
                html += '<div class="mode-desc">' + qCount + ' questions &bull; ' + topicCount + ' topics</div></div>';
            }
        } else {
            var chapters = {};
            for (var i = 0; i < questions.length; i++) {
                if (questions[i].subject === subject) {
                    var ch = questions[i].chapter;
                    if (!chapters[ch]) chapters[ch] = 0;
                    chapters[ch]++;
                }
            }
            var keys = Object.keys(chapters).sort(function(a, b) { return Number(a) - Number(b); });
            for (var i = 0; i < keys.length; i++) {
                html += '<div class="quiz-mode-card" onclick="showChapterQuizOptions(' + keys[i] + ', \'' + subject.replace(/'/g, "\\'") + '\')">';
                html += '<div class="mode-title">Chapter ' + keys[i] + '</div>';
                html += '<div class="mode-desc">' + chapters[keys[i]] + ' questions</div></div>';
            }
        }
        $("chapterGrid").innerHTML = html || "<p>No chapters available</p>";
        $("chapterGrid").style.display = "";
        $("chapterQuizOptions").style.display = "none";
    }

    function showSubjectList() {
        $("subjectListView").style.display = "block";
        $("chapterListView").style.display = "none";
    }

    function showChapterQuizOptions(chapterNum, subject) {
        var chapterQuestions = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].subject === subject && questions[i].chapter == chapterNum) {
                chapterQuestions.push(questions[i]);
            }
        }
        if (chapterQuestions.length === 0) { alert("No questions for this chapter."); return; }
        $("chapterGrid").style.display = "none";
        var panel = $("chapterQuizOptions");
        panel.style.display = "block";
        var topicCount = {};
        for (var i = 0; i < chapterQuestions.length; i++) {
            var t = chapterQuestions[i].topic || "General";
            if (!topicCount[t]) topicCount[t] = 0;
            topicCount[t]++;
        }
        var numTopics = Object.keys(topicCount).length;
        var html = '<button class="mode-back-btn" onclick="backToChapters()">&#8592; Back to Chapters</button>';
        html += '<h3>' + subject + ' — Chapter ' + chapterNum + '</h3>';
        html += '<p>' + chapterQuestions.length + ' questions &bull; ' + numTopics + ' topics</p>';
        html += '<div class="quiz-mode-grid">';
        html += '<div class="quiz-mode-card" onclick="showTopicPicker(' + chapterNum + ', \'' + subject.replace(/'/g, "\\'") + '\')">';
        html += '<div class="quiz-mode-icon">&#9889;</div>';
        html += '<h4>Quick Practice</h4>';
        html += '<p>' + Math.min(20, chapterQuestions.length) + ' questions &bull; 30 min<br>Pick a topic or random mix</p>';
        html += '</div>';
        html += '<div class="quiz-mode-card" onclick="launchChapterMode(' + chapterNum + ', \'' + subject.replace(/'/g, "\\'") + '\', \'test\')">';
        html += '<div class="quiz-mode-icon">&#128218;</div>';
        html += '<h4>Chapter Test</h4>';
        html += '<p>30 questions &bull; 40 min<br>67% straight + 33% scenario</p>';
        html += '</div>';
        html += '<div class="quiz-mode-card" onclick="launchChapterMode(' + chapterNum + ', \'' + subject.replace(/'/g, "\\'") + '\', \'weak\')">';
        html += '<div class="quiz-mode-icon">&#128200;</div>';
        html += '<h4>Weak Areas</h4>';
        html += '<p>Mistakes from this chapter<br>Fix your weak points</p>';
        html += '</div>';
        html += '</div>';
        panel.innerHTML = html;
    }

    function backToChapters() {
        $("chapterGrid").style.display = "";
        $("chapterQuizOptions").style.display = "none";
    }

    function showTopicPicker(chapterNum, subject) {
        var chapterQuestions = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].subject === subject && questions[i].chapter == chapterNum) {
                chapterQuestions.push(questions[i]);
            }
        }
        var topics = {};
        for (var i = 0; i < chapterQuestions.length; i++) {
            var t = chapterQuestions[i].topic || "General";
            if (!topics[t]) topics[t] = 0;
            topics[t]++;
        }
        var panel = $("chapterQuizOptions");
        var html = '<button class="mode-back-btn" onclick="showChapterQuizOptions(' + chapterNum + ', \'' + subject.replace(/'/g, "\\'") + '\')">&#8592; Back to Modes</button>';
        html += '<h3>&#9889; Quick Practice — Pick a Topic</h3>';
        html += '<p>Choose a topic from Chapter ' + chapterNum + '</p>';
        html += '<div class="quiz-mode-grid">';
        html += '<div class="quiz-mode-card quiz-mode-random" onclick="launchRandomQuiz(' + chapterNum + ', \'' + subject.replace(/'/g, "\\'") + '\')">';
        html += '<div class="quiz-mode-icon">&#127922;</div>';
        html += '<div class="mode-title">Random Topics</div>';
        html += '<div class="mode-desc">' + Math.min(20, chapterQuestions.length) + ' questions &bull; 30 min<br>Mixed topics from this chapter</div></div>';
        var topicKeys = Object.keys(topics).sort();
        for (var i = 0; i < topicKeys.length; i++) {
            html += '<div class="quiz-mode-card" onclick="launchTopicPractice(' + chapterNum + ', \'' + subject.replace(/'/g, "\\'") + '\', \'' + topicKeys[i].replace(/'/g, "\\'") + '\')">';
            html += '<div class="mode-title">' + topicKeys[i] + '</div>';
            html += '<div class="mode-desc">' + topics[topicKeys[i]] + ' questions</div></div>';
        }
        html += '</div>';
        panel.innerHTML = html;
    }

    function launchTopicPractice(chapterNum, subject, topic) {
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            var q = questions[i];
            if (q.subject === subject && q.chapter == chapterNum && (topic === "all" || q.topic === topic)) {
                filtered.push(q);
            }
        }
        if (filtered.length === 0) { alert("No questions available."); return; }
        var count = Math.min(15, filtered.length);
        var selected = ExamEngine.selectBalanced(filtered, count);
        startQuizUI(selected, 20, "practice", subject, chapterNum);
    }

    function launchChapterMode(chapterNum, subject, mode) {
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].subject === subject && questions[i].chapter == chapterNum) {
                filtered.push(questions[i]);
            }
        }
        if (filtered.length === 0) { alert("No questions available for this chapter."); return; }
        var count, time;
        if (mode === "test") {
            count = Math.min(30, filtered.length);
            time = 40;
        } else if (mode === "weak") {
            var weak = getWeakQuestions();
            var chapterWeak = [];
            for (var i = 0; i < weak.length; i++) {
                if (weak[i].subject === subject && weak[i].chapter == chapterNum) chapterWeak.push(weak[i]);
            }
            if (chapterWeak.length === 0) { alert("No weak areas found for this chapter. Complete some quizzes first!"); return; }
            count = Math.min(15, chapterWeak.length);
            time = 20;
            filtered = chapterWeak;
        } else {
            count = Math.min(15, filtered.length);
            time = 20;
        }
        var selected = balancedSelect(filtered, count);
        startQuizUI(selected, time, mode, subject, chapterNum);
    }

    function balancedSelect(pool, count, opts) {
        return ExamEngine.selectBalanced(pool, count, opts);
    }

    // One question — or one whole scenario stimulus set — per similarity set,
    // then one question per identical option fingerprint. Both layers are
    // order-preserving no-ops when there is nothing to remove, and the
    // fingerprint layer works even before the similarity data has loaded.
    function dedupeSelection(list) {
        var out = list;
        if (typeof Similarity !== "undefined" && Similarity) out = Similarity.filterUnits(out);
        return ExamEngine.fingerprintDedupe(out);
    }

    // What the similarity filter dropped from a hand-picked list, for the
    // preview note: pairs that no longer both appear in the kept list.
    function resolvedSimilarPairs(before, after) {
        if (typeof Similarity === "undefined" || !Similarity || !Similarity.isReady()) return [];
        var kept = {};
        for (var i = 0; i < after.length; i++) if (after[i]) kept[after[i].id] = true;
        var pairs = Similarity.findDuplicates(before);
        var out = [];
        for (var p = 0; p < pairs.length; p++) {
            if (!(kept[pairs[p].a] && kept[pairs[p].b])) out.push(pairs[p]);
        }
        return out;
    }

    function similarityNoteHtml(before, after) {
        var removed = before.length - after.length;
        if (removed <= 0) return "";
        var resolved = resolvedSimilarPairs(before, after);
        var h = '<div style="background:#fff7ed;border:1px solid #fdba74;border-radius:6px;padding:6px 8px;margin-bottom:6px;font-size:11px;color:#9a3412;">';
        h += '<strong>&#9888; Similarity filter:</strong> removed ' + removed + ' similar question(s) from this list.';
        if (resolved.length > 0) {
            var shown = [];
            for (var i = 0; i < resolved.length && i < 3; i++) shown.push(resolved[i].a + ' &asymp; ' + resolved[i].b);
            h += '<br>' + shown.join('; ') + (resolved.length > 3 ? '; &hellip;' : '');
        }
        h += '</div>';
        return h;
    }

    function getWeakQuestions() {
        var wrongIds = {};
        for (var i = 0; i < allAttempts.length; i++) {
            var a = allAttempts[i];
            if (a.questions && a.questions.length) {
                for (var j = 0; j < a.questions.length; j++) {
                    if (a.questions[j].correct === false) wrongIds[a.questions[j].questionId] = true;
                }
            }
        }
        var weak = [];
        for (var i = 0; i < questions.length; i++) {
            if (wrongIds[questions[i].id]) weak.push(questions[i]);
        }
        return weak;
    }

    function showModeDetail(mode) {
        var panel = $("modeDetailPanel");
        if (!panel) return;
        var html = "";
        if (mode === "quick") {
            html = '<div class="mode-detail">';
            html += '<h4>&#9889; Quick Practice</h4>';
            html += '<p class="mode-desc">Fast revision session. Pick a subject or do all.</p>';
            html += '<div class="mode-info">';
            html += '<div class="mode-info-item"><strong>10</strong> questions</div>';
            html += '<div class="mode-info-item"><strong>15 min</strong> time limit</div>';
            html += '<div class="mode-info-item">Instant feedback</div>';
            html += '</div>';
            html += '<div class="mode-subject-select"><label>Subject</label>';
            html += '<select id="quickSubject"><option value="all">All Subjects</option>';
            var subs = {};
            for (var i = 0; i < questions.length; i++) {
                var s = questions[i].subject;
                if (!subs[s]) subs[s] = 0;
                subs[s]++;
            }
            var skeys = Object.keys(subs).sort();
            for (var i = 0; i < skeys.length; i++) {
                html += '<option value="' + skeys[i] + '">' + skeys[i] + ' (' + subs[skeys[i]] + ')</option>';
            }
            html += '</select></div>';
            html += '<button class="mode-start-btn" onclick="launchQuickPractice()">Start Practice</button>';
            html += '<button class="mode-back-btn" onclick="hideModeDetail()">Back</button>';
            html += '</div>';
        } else if (mode === "chapter") {
            var subjectCounts = {};
            for (var i = 0; i < questions.length; i++) {
                var s = questions[i].subject;
                subjectCounts[s] = (subjectCounts[s] || 0) + 1;
            }
            html = '<div class="mode-detail">';
            html += '<h4>&#128218; Chapter Test</h4>';
            html += '<p class="mode-desc">Assessment covering one full subject. Balanced topic coverage.</p>';
            html += '<div class="mode-info">';
            html += '<div class="mode-info-item"><strong>30</strong> questions</div>';
            html += '<div class="mode-info-item"><strong>40 min</strong> time limit</div>';
            html += '<div class="mode-info-item">Score + review</div>';
            html += '</div>';
            html += '<div class="mode-subject-select"><label>Select Subject</label>';
            html += '<select id="chapterSubject">';
            var skeys = Object.keys(subjectCounts).sort();
            for (var i = 0; i < skeys.length; i++) {
                html += '<option value="' + skeys[i] + '">' + skeys[i] + ' (' + subjectCounts[skeys[i]] + ')</option>';
            }
            html += '</select></div>';
            html += '<button class="mode-start-btn" onclick="launchChapterTest()">Start Test</button>';
            html += '<button class="mode-back-btn" onclick="hideModeDetail()">Back</button>';
            html += '</div>';
        } else if (mode === "fullbook") {
            var total = questions.length;
            html = '<div class="mode-detail">';
            html += '<h4>&#128214; Full Book Test</h4>';
            html += '<p class="mode-desc">Comprehensive exam. All chapters, balanced difficulty.</p>';
            html += '<div class="mode-info">';
            html += '<div class="mode-info-item"><strong>60</strong> questions</div>';
            html += '<div class="mode-info-item"><strong>80 min</strong> time limit</div>';
            html += '<div class="mode-info-item">Full review + weak analysis</div>';
            html += '</div>';
            html += '<button class="mode-start-btn" onclick="launchFullBookTest()">Start Test</button>';
            html += '<button class="mode-back-btn" onclick="hideModeDetail()">Back</button>';
            html += '</div>';
        } else if (mode === "weak") {
            var weakCount = getWeakQuestions().length;
            html = '<div class="mode-detail">';
            html += '<h4>&#128200; Weak Areas</h4>';
            html += '<p class="mode-desc">Questions you got wrong before. Focus on improvement.</p>';
            html += '<div class="mode-info">';
            html += '<div class="mode-info-item"><strong>' + Math.min(10, weakCount) + '</strong> questions</div>';
            html += '<div class="mode-info-item"><strong>15 min</strong> time limit</div>';
            html += '<div class="mode-info-item">Targeted practice</div>';
            html += '</div>';
            html += '<button class="mode-start-btn" onclick="launchWeakPractice()">Start Practice</button>';
            html += '<button class="mode-back-btn" onclick="hideModeDetail()">Back</button>';
            html += '</div>';
        }
        panel.innerHTML = html;
        panel.style.display = "block";
    }

    function hideModeDetail() {
        var panel = $("modeDetailPanel");
        if (panel) panel.style.display = "none";
    }

    function launchQuickPractice() {
        var sel = $("quickSubject");
        var f = sel ? sel.value : "all";
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            if (f === "all" || questions[i].subject === f) filtered.push(questions[i]);
        }
        if (filtered.length < 5) { alert("Not enough questions. Need at least 5."); return; }
        var selected = ExamEngine.selectBalanced(filtered, Math.min(10, filtered.length), { evenKey: "chapter" });
        startQuizUI(selected, 15, "quick", f, "all");
    }

    function launchChapterTest() {
        var sel = $("chapterSubject");
        var subject = sel ? sel.value : "Computer Science";
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].subject === subject) filtered.push(questions[i]);
        }
        if (filtered.length < 10) { alert("Not enough questions for this subject. Need at least 10."); return; }
        var selected = balancedSelect(filtered, Math.min(30, filtered.length), { evenKey: "chapter" });
        startQuizUI(selected, 40, "chapter", subject, "all");
    }

    function launchFullBookTest() {
        if (questions.length < 20) { alert("Not enough questions. Need at least 20."); return; }
        var selected = balancedSelect(questions, Math.min(60, questions.length), { evenKey: "chapter" });
        startQuizUI(selected, 80, "fullbook", "all", "all");
    }

    function launchSubjectFullBook(subject) {
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].subject === subject) filtered.push(questions[i]);
        }
        if (filtered.length < 20) { alert("Not enough questions for a Full Book Test in " + subject + ". Found " + filtered.length + ", need at least 20."); return; }
        var selected = ExamEngine.selectBalanced(filtered, Math.min(60, filtered.length), { evenKey: "chapter" });
        startQuizUI(selected, 80, "fullbook", subject, "all");
    }

    function launchWeakPractice() {
        var weak = getWeakQuestions();
        if (weak.length === 0) { alert("No weak areas found. Complete some quizzes first!"); return; }
        var selected = ExamEngine.selectBalanced(weak, Math.min(10, weak.length));
        startQuizUI(selected, 15, "weak", "all", "all");
    }

    function launchRandomQuiz(chapterNum, subject) {
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].subject === subject && questions[i].chapter == chapterNum) filtered.push(questions[i]);
        }
        if (filtered.length === 0) { alert("No questions available for this chapter."); return; }
        var count = Math.min(20, filtered.length);
        var selected = ExamEngine.selectBalanced(filtered, count, { evenKey: "topic" });
        startQuizUI(selected, 30, "random", subject, chapterNum);
    }

    function startQuizUI(selected, timeMinutes, mode, subject, chapter, aId) {
        QuizEngine.startQuiz(selected, mode, subject || "all", chapter || "all", aId || "");
        QuizEngine.setTimerMinutes(timeMinutes);
        $("loginPage").style.display = "none";
        // Hide every role dashboard, not just the student one — otherwise a
        // teacher/principal launching a quiz keeps their dashboard visible
        // behind it. backToDashboard()/showDashboard() restore the right one.
        dashboardsHide();
        $("quiz").style.display = "block";
        $("result").style.display = "none";
        $("review").style.display = "none";
        $("homeBtn").style.display = "inline-block";
        if (typeof history !== "undefined" && location.hash !== "#quiz") history.pushState({ page: "quiz" }, "", "#quiz");
        QuizEngine.displayQuestion();
        QuizEngine.startTimer();
    }

    function launchQuiz(subject, chapter, topic, count) {
        var qs = [];
        if (topic === "all") {
            qs = getQuestionsByChapter(subject, chapter);
        } else {
            qs = getQuestionsByTopic(subject, chapter, topic);
        }
        if (qs.length === 0) { alert("No questions available"); return; }
        if (count && qs.length > count) qs = ExamEngine.selectBalanced(qs, count);
        else qs = dedupeSelection(shuffleArray(qs));
        startQuizUI(qs, 20, "practice", subject, chapter);
    }

    function startPractice() {
        var el = $("practiceSubject");
        var f = el ? el.value : "all";
        var filtered = [];
        for (var i = 0; i < questions.length; i++) {
            if (f === "all" || questions[i].subject === f) filtered.push(questions[i]);
        }
        if (filtered.length === 0) { alert("No questions available for this subject."); return; }
        startQuizUI(dedupeSelection(shuffleArray(filtered)), 60, "practice", f, "all");
    }

    function startAssignmentQuiz(aid) {
        var a = null;
        for (var i = 0; i < assignments.length; i++) { if (assignments[i].id === aid) { a = assignments[i]; break; } }
        if (!a || a.questions.length === 0) { alert("This assignment has no questions."); return; }
        var user = Auth.getUser();
        var state = getAssignmentState(a, user ? user.id : null);
        if (state === "submitted") { alert("You have already submitted this assignment. Only one attempt is allowed."); return; }
        if (state === "closed") { alert("The due date for this assignment has passed. It can no longer be attempted."); return; }
        var activeQuizQuestions = [];
        var missing = 0;
        for (var i = 0; i < a.questions.length; i++) {
            var found = false;
            for (var j = 0; j < questions.length; j++) {
                if (questions[j].id === a.questions[i]) { activeQuizQuestions.push(questions[j]); found = true; break; }
            }
            if (!found) missing++;
        }
        if (missing > 0) console.warn("Assignment " + a.title + ": " + missing + " questions not found in question bank.");
        activeQuizQuestions = shuffleArray(activeQuizQuestions);
        if (activeQuizQuestions.length === 0) { alert("Assignment questions not found."); return; }
        startQuizUI(activeQuizQuestions, a.timeLimit || 60, "assignment", a.subject, "all", aid);
    }

    function showTeacherTab(tab) {
        var user = Auth.getUser();
        if (user) {
            var tSubs = (user.subjects && user.subjects.length > 0) ? user.subjects : [];
            if (tSubs.length === 0 && user.classSubjects) {
                for (var cid in user.classSubjects) {
                    for (var si = 0; si < user.classSubjects[cid].length; si++) {
                        if (tSubs.indexOf(user.classSubjects[cid][si]) === -1) tSubs.push(user.classSubjects[cid][si]);
                    }
                }
            }
            $("teacherSubjectDisplay").textContent = tSubs.join(", ") || "N/A";
        }
        var map = { classes: 0, students: 1, questionbank: 2, assignments: 3, analytics: 4, offlineexam: 5, omrcheck: 6 };
        var ids = ["teacherClassesTab", "teacherStudentsTab", "teacherQuestionBankTab", "teacherAssignmentsTab", "teacherAnalyticsTab", "teacherOfflineExamTab", "teacherOmrCheckTab"];
        for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) el.style.display = "none"; }
        activateTab("#teacherDashboard", map[tab]);
        if (tab === "classes") { $("teacherClassesTab").style.display = "block"; renderClasses(); }
        else if (tab === "students") { $("teacherStudentsTab").style.display = "block"; renderTeacherStudents(); }
        else if (tab === "questionbank") {
            $("teacherQuestionBankTab").style.display = "block";
            var user = Auth.getUser();
            var mySubjects = (user && user.subjects) ? user.subjects : (user && user.subject ? [user.subject] : []);
            var sel = $("qbFilterSubject");
            if (mySubjects.length === 1) {
                sel.value = mySubjects[0];
            } else if (mySubjects.length > 1) {
                var opts = sel.options;
                for (var i = 1; i < opts.length; i++) {
                    opts[i].style.display = mySubjects.indexOf(opts[i].value) !== -1 ? "" : "none";
                }
            }
            renderQuestions();
        }
        else if (tab === "assignments") { $("teacherAssignmentsTab").style.display = "block"; renderAssignments(); }
        else if (tab === "analytics") { $("teacherAnalyticsTab").style.display = "block"; showClassCards(); }
        else if (tab === "offlineexam") { $("teacherOfflineExamTab").style.display = "block"; oeInit(); }
        else if (tab === "omrcheck") { $("teacherOmrCheckTab").style.display = "block"; oeCheckInit(); }
    }

    var selectedAnalyticsClassId = null;

    function showClassCards() {
        selectedAnalyticsClassId = null;
        var cards = $("teacherClassCards");
        var content = $("classAnalyticsContent");
        var back = $("backToClassCards");
        var existingOverview = $("teacherAnalyticsOverview");
        if (existingOverview) existingOverview.parentNode.removeChild(existingOverview);
        if (cards) cards.style.display = "block";
        if (content) { content.style.display = "none"; content.innerHTML = ""; }
        if (back) back.style.display = "none";
        renderTeacherClassCards();
    }


    function renderTeacherClassCards() {
        var c = $("teacherClassCards");
        if (!c) return;
        var user = Auth.getUser();
        var myClassIds = (user && user.classes) ? user.classes : [];
        if (myClassIds.length === 0) { c.innerHTML = "<p>No classes assigned yet.</p>"; return; }
        var h = '<div class="overview-cards">';
        for (var i = 0; i < classes.length; i++) {
            if (myClassIds.indexOf(classes[i].id) === -1) continue;
            var cid = classes[i].id;
            var cname = classes[i].name;
            var studentCount = 0;
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].classId === cid) studentCount++;
            }
            var ca = [];
            for (var j = 0; j < allAttempts.length; j++) {
                for (var k = 0; k < studentAccounts.length; k++) {
                    if (studentAccounts[k].id === allAttempts[j].studentId && studentAccounts[k].classId === cid) { ca.push(allAttempts[j]); break; }
                }
            }
            var avg = 0;
            if (ca.length > 0) { for (var j = 0; j < ca.length; j++) avg += ca[j].percentage; avg = (avg / ca.length).toFixed(0); }
            h += '<div class="overview-card" style="cursor:pointer;" onclick="loadClassAnalytics(\'' + cid + '\')">' +
                '<div class="card-icon">&#128218;</div>' +
                '<div class="card-value">' + cname + '</div>' +
                '<div class="card-label">' + studentCount + ' Students &bull; ' + ca.length + ' Attempts &bull; Avg: ' + avg + '%</div>' +
                '</div>';
        }
        h += '</div>';
        c.innerHTML = h;
    }


    function insightNavigate(target, entityData) {
        if (target === "students") {
            if (selectedAnalyticsClassId) {
                showTeacherTab("students");
                var classFilter = $("teacherStudentsClassFilter");
                if (classFilter) classFilter.value = selectedAnalyticsClassId;
                filterStudentTable("teacherStudents");
                if (entityData && entityData.affectedStudentIds && entityData.affectedStudentIds.length > 0) {
                    var table = $("teacherStudentsTable");
                    if (table) {
                        var rows = table.querySelectorAll("tbody tr");
                        var affectedIdsLower = [];
                        for (var a = 0; a < entityData.affectedStudentIds.length; a++) {
                            affectedIdsLower.push(entityData.affectedStudentIds[a].toLowerCase());
                        }
                        for (var i = 0; i < rows.length; i++) {
                            var rowId = (rows[i].getAttribute("data-id") || "").toLowerCase();
                            if (affectedIdsLower.indexOf(rowId) !== -1) {
                                rows[i].style.display = "";
                                rows[i].style.background = "var(--bg-active, #eff6ff)";
                                rows[i].style.fontWeight = "600";
                            } else {
                                rows[i].style.display = "none";
                            }
                        }
                    }
                }
            } else {
                showTeacherTab("students");
            }
        } else if (target === "topics") {
            var topicSection = $("topicMasterySection");
            if (topicSection) topicSection.scrollIntoView({ behavior: "smooth" });
            if (entityData && entityData.affectedTopics && entityData.affectedTopics.length > 0) {
                var topicItems = document.querySelectorAll(".topic-mastery-item");
                var topicBars = document.querySelectorAll(".topic-mastery-bar");
                for (var i = 0; i < topicItems.length; i++) {
                    var topicName = topicItems[i].getAttribute("data-topic");
                    if (entityData.affectedTopics.indexOf(topicName) === -1) {
                        topicItems[i].style.opacity = "0.3";
                    } else {
                        topicItems[i].style.opacity = "1";
                        topicItems[i].style.border = "2px solid var(--primary, #6366f1)";
                    }
                }
                for (var i = 0; i < topicBars.length; i++) {
                    var topicName = topicBars[i].getAttribute("data-topic");
                    if (entityData.affectedTopics.indexOf(topicName) === -1) {
                        topicBars[i].style.opacity = "0.3";
                    } else {
                        topicBars[i].style.opacity = "1";
                    }
                }
            }
        } else if (target === "performance") {
            var trendSection = document.querySelector(".chart-section h4");
            if (trendSection) trendSection.scrollIntoView({ behavior: "smooth" });
        } else if (target === "questions") {
            var questionsSection = $("difficultQuestionsSection");
            if (questionsSection) questionsSection.scrollIntoView({ behavior: "smooth" });
            if (entityData && entityData.affectedQuestionIds && entityData.affectedQuestionIds.length > 0) {
                var questionRows = document.querySelectorAll(".question-row");
                for (var i = 0; i < questionRows.length; i++) {
                    var questionId = questionRows[i].getAttribute("data-question-id");
                    if (entityData.affectedQuestionIds.indexOf(questionId) === -1) {
                        questionRows[i].style.opacity = "0.3";
                    } else {
                        questionRows[i].style.opacity = "1";
                        questionRows[i].style.border = "2px solid var(--primary, #6366f1)";
                    }
                }
            }
        }
    }

    function renderRecommendationsPanel(container, recommendations, title) {
        if (!container) return;
        title = title || "Teacher Recommendations";
        var existing = container.querySelector(".recommendations-panel");
        if (existing) existing.parentNode.removeChild(existing);
        if (!recommendations || recommendations.length === 0) {
            var noRecsDiv = document.createElement("div");
            noRecsDiv.className = "recommendations-panel";
            noRecsDiv.innerHTML = '<div class="chart-section" style="margin-top:20px;"><h4>&#128161; ' + title + '</h4><div class="rec-card rec-ok"><span class="rec-icon">&#10003;</span><div class="rec-body"><div class="rec-title">No immediate recommendations</div><div class="rec-message">Class performance is stable. Continue monitoring.</div></div></div></div>';
            container.appendChild(noRecsDiv);
            return;
        }
        var h = '<div class="chart-section" style="margin-top:20px;"><h4>&#128161; ' + title + '</h4><div class="rec-list">';
        var typeConfig = {
            student_support: { icon: "&#9888;", color: "var(--error)", cardClass: "rec-critical" },
            topic_intervention: { icon: "&#9888;", color: "var(--warning, #f59e0b)", cardClass: "rec-warn" },
            question_review: { icon: "&#128269;", color: "var(--warning, #f59e0b)", cardClass: "rec-warn" },
            declining_performance: { icon: "&#128201;", color: "var(--error)", cardClass: "rec-critical" },
            difficulty_review: { icon: "&#9888;", color: "var(--warning, #f59e0b)", cardClass: "rec-warn" },
            bloom_review: { icon: "&#128218;", color: "var(--primary, #6366f1)", cardClass: "rec-info" },
            positive_strength: { icon: "&#10003;", color: "var(--success)", cardClass: "rec-ok" },
            improving_performance: { icon: "&#128200;", color: "var(--success)", cardClass: "rec-ok" }
        };
        for (var i = 0; i < recommendations.length; i++) {
            var r = recommendations[i];
            var cfg = typeConfig[r.type] || { icon: "&#8505;", color: "var(--text-mid)", cardClass: "rec-info" };
            h += '<div class="rec-card ' + cfg.cardClass + '">';
            h += '<span class="rec-icon" style="color:' + cfg.color + ';">' + cfg.icon + '</span>';
            h += '<div class="rec-body">';
            h += '<div class="rec-title">' + (r.title || r.type) + '</div>';
            h += '<div class="rec-message">' + r.message + '</div>';
            if (r.evidence && r.evidence.length > 0) {
                h += '<div class="rec-evidence">';
                for (var ei = 0; ei < Math.min(r.evidence.length, 3); ei++) {
                    var line = r.evidence[ei];
                    line = line.replace(/([A-Z]+-\d+)/g, function(match) {
                        var name = getStudentName(match);
                        return name !== match ? name + " (" + match + ")" : match;
                    });
                    h += '<div class="rec-evidence-line">' + line + '</div>';
                }
                if (r.evidence.length > 3) {
                    h += '<div class="rec-evidence-line rec-more">+' + (r.evidence.length - 3) + ' more</div>';
                }
                h += '</div>';
            }
            if (r.action) {
                h += '<div class="rec-action">';
                if (r.actionLabel) {
                    var entityData = r.data ? JSON.stringify(r.data).replace(/"/g, '&quot;') : '';
                    h += '<span class="rec-action-text">' + r.action + '</span>';
                    h += '<button class="rec-link" onclick="recNavigate(\'' + r.actionTarget + '\', ' + (entityData || 'null') + ')">' + r.actionLabel + ' &rarr;</button>';
                } else {
                    h += '<span class="rec-action-text">' + r.action + '</span>';
                }
                h += '</div>';
            }
            h += '</div></div>';
        }
        h += '</div></div>';
        var recDiv = document.createElement("div");
        recDiv.className = "recommendations-panel";
        recDiv.innerHTML = h;
        container.appendChild(recDiv);
    }

    function recNavigate(target, entityData) {
        insightNavigate(target, entityData);
    }

    function renderActionableInsightsPanel(container, insights, title) {
        if (!container) return;
        title = title || "Actionable Insights";
        if (!insights || insights.length === 0) {
            var noDiv = document.createElement("div");
            noDiv.className = "recommendations-panel";
            noDiv.innerHTML = '<div class="chart-section" style="margin-top:20px;"><h4>&#128161; ' + title + '</h4><div class="rec-card rec-ok"><span class="rec-icon">&#10003;</span><div class="rec-body"><div class="rec-title">No actionable insights</div><div class="rec-message">Insufficient data or no patterns detected.</div></div></div></div>';
            container.appendChild(noDiv);
            return;
        }
        var h = '<div class="chart-section" style="margin-top:20px;"><h4>&#128161; ' + title + '</h4>';
        h += '<p style="font-size:0.8rem;color:var(--text-mid);margin-bottom:12px;">Insights ranked by impact score (students affected x accuracy gap x data confidence).</p>';
        h += '<div class="rec-list">';
        var typeConfig = {
            topic_student_support: { icon: "&#9888;", color: "var(--error)", cardClass: "rec-critical" },
            student_risk_alert: { icon: "&#9888;", color: "var(--error)", cardClass: "rec-critical" },
            question_review_needed: { icon: "&#128269;", color: "var(--warning, #f59e0b)", cardClass: "rec-warn" },
            declining_trend_alert: { icon: "&#128201;", color: "var(--error)", cardClass: "rec-critical" },
            difficulty_concern: { icon: "&#9888;", color: "var(--warning, #f59e0b)", cardClass: "rec-warn" },
            bloom_concern: { icon: "&#128218;", color: "var(--primary, #6366f1)", cardClass: "rec-info" },
            practice_assessment_gap: { icon: "&#128202;", color: "var(--accent)", cardClass: "rec-warn" }
        };
        for (var i = 0; i < insights.length; i++) {
            var ins = insights[i];
            var cfg = typeConfig[ins.type] || { icon: "&#8505;", color: "var(--text-mid)", cardClass: "rec-info" };
            var pc = (ins.data && ins.data.priorityCalculation) ? ins.data.priorityCalculation : null;
            var priorityColor = ins.priority === "critical" ? "var(--error)" : ins.priority === "high" ? "var(--warning, #f59e0b)" : ins.priority === "medium" ? "var(--accent)" : "var(--text-mid)";
            h += '<div class="rec-card ' + cfg.cardClass + '">';
            h += '<span class="rec-icon" style="color:' + cfg.color + ';">' + cfg.icon + '</span>';
            h += '<div class="rec-body">';
            h += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">';
            h += '<div class="rec-title">' + (ins.title || ins.type) + '</div>';
            h += '<span style="font-size:0.7rem;font-weight:600;padding:2px 8px;border-radius:4px;background:' + priorityColor + '22;color:' + priorityColor + ';text-transform:uppercase;">' + ins.priority + '</span>';
            h += '</div>';
            if (ins.explanation) {
                h += '<div class="rec-message" style="font-size:0.85rem;">' + ins.explanation + '</div>';
            }
            if (pc) {
                h += '<div style="font-size:0.75rem;color:var(--text-mid);margin:4px 0;padding:6px 10px;background:var(--bg-main);border-radius:6px;">';
                h += '<strong>Impact:</strong> ' + pc.affectedStudents + '/' + pc.totalStudents + ' students | Gap: ' + pc.accuracyGap + '% | Confidence: ' + pc.confidence + ' | Score: ' + pc.impactScore;
                h += '</div>';
            }
            if (ins.evidence && ins.evidence.length > 0) {
                h += '<div class="rec-evidence">';
                for (var ei = 0; ei < Math.min(ins.evidence.length, 3); ei++) {
                    var line = ins.evidence[ei];
                    line = line.replace(/([A-Z]+-\d+)/g, function(match) {
                        var name = getStudentName(match);
                        return name !== match ? name + " (" + match + ")" : match;
                    });
                    h += '<div class="rec-evidence-line">' + line + '</div>';
                }
                if (ins.evidence.length > 3) {
                    h += '<div class="rec-evidence-line rec-more">+' + (ins.evidence.length - 3) + ' more</div>';
                }
                h += '</div>';
            }
            if (ins.dataSufficiency) {
                var dsColor = ins.dataSufficiency === "high" ? "var(--success)" : ins.dataSufficiency === "medium" ? "var(--accent)" : ins.dataSufficiency === "low" ? "var(--warning, #f59e0b)" : "var(--text-mid)";
                h += '<div style="font-size:0.7rem;color:' + dsColor + ';margin-bottom:4px;">Data: ' + ins.dataSufficiency.charAt(0).toUpperCase() + ins.dataSufficiency.slice(1) + '</div>';
            }
            if (ins.action) {
                h += '<div class="rec-action">';
                if (ins.actionLabel) {
                    var entityData = ins.data ? JSON.stringify(ins.data).replace(/"/g, '&quot;') : '';
                    h += '<span class="rec-action-text">' + ins.action + '</span>';
                    h += '<button class="rec-link" onclick="recNavigate(\'' + ins.actionTarget + '\', ' + (entityData || 'null') + ')">' + ins.actionLabel + ' &rarr;</button>';
                } else {
                    h += '<span class="rec-action-text">' + ins.action + '</span>';
                }
                h += '</div>';
            }
            h += '</div></div>';
        }
        h += '</div></div>';
        var recDiv = document.createElement("div");
        recDiv.className = "recommendations-panel";
        recDiv.innerHTML = h;
        container.appendChild(recDiv);
    }

    // Class analytics stay inside the teacher's own scope. The class is
    // checked here and the subject list rides along on every filter via
    // analyticsFilters, so no view can forget either. The principal sees
    // the whole school, and a session without a signed-in user (tests,
    // direct open) plus legacy teacher records with no classes listed are
    // unrestricted rather than suddenly showing empty dashboards.
    function analyticsClassAllowed(cid) {
        var role = Auth.getRole();
        var user = Auth.getUser();
        if (!user || role === "principal") return true;
        if (role !== "teacher" && role !== "classteacher") return true;
        var mine = user.classes || (user.classId ? [user.classId] : []);
        if (mine.length === 0) return true;
        for (var i = 0; i < mine.length; i++) { if (mine[i] === cid) return true; }
        return false;
    }

    // Single place that builds analytics query filters: always the class,
    // plus the subjects the teacher actually teaches in that class (her
    // per-class subject record first, else her general subject list).
    // Empty subject records, the principal and signed-out sessions get no
    // subject filter and see everything in the class.
    function analyticsFilters(cid, extra) {
        var f = { classId: cid };
        var role = Auth.getRole();
        var user = Auth.getUser();
        if (user && (role === "teacher" || role === "classteacher")) {
            var subs = [];
            var cs = user.classSubjects;
            if (cs && cs[cid] && cs[cid].length) subs = cs[cid];
            else if (user.subjects && user.subjects.length) subs = user.subjects;
            if (subs.length > 0) f.subjects = subs;
        }
        if (extra) { for (var k in extra) { f[k] = extra[k]; } }
        return f;
    }

    function loadClassAnalytics(cid) {
        if (!analyticsClassAllowed(cid)) {
            var denyCards = $("teacherClassCards");
            var denyContent = $("classAnalyticsContent");
            var denyBack = $("backToClassCards");
            if (denyCards) denyCards.style.display = "none";
            if (denyBack) denyBack.style.display = "inline-block";
            if (denyContent) {
                denyContent.style.display = "block";
                denyContent.innerHTML = '<div class="chart-section"><p style="text-align:center;color:var(--text-mid);padding:20px;">You can only open analytics for classes you teach.</p></div>';
            }
            return;
        }
        selectedAnalyticsClassId = cid;
        var cards = $("teacherClassCards");
        var content = $("classAnalyticsContent");
        var back = $("backToClassCards");
        var existingOverview = $("teacherAnalyticsOverview");
        if (existingOverview) existingOverview.parentNode.removeChild(existingOverview);
        if (cards) cards.style.display = "none";
        if (content) content.style.display = "block";
        if (back) back.style.display = "inline-block";
        renderClassAnalyticsContent(cid);
        refreshAttemptsFromFirestore(function() { renderClassAnalyticsContent(cid); });
    }

    function renderClasses() {
        var c = $("classesList");
        if (!c) return;
        var user = Auth.getUser();
        var myClassIds = (user && user.classes) ? user.classes : [];
        var myClasses = [];
        for (var i = 0; i < classes.length; i++) {
            if (myClassIds.length === 0 || myClassIds.indexOf(classes[i].id) !== -1) myClasses.push(classes[i]);
        }
        if (myClasses.length === 0) { c.innerHTML = "<p>No classes assigned to you.</p>"; return; }
        var totalStudents = 0;
        var totalAttempts = 0;
        var avg = 0;
        for (var i = 0; i < myClasses.length; i++) {
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].classId === myClasses[i].id) totalStudents++;
            }
        }
        for (var i = 0; i < allAttempts.length; i++) {
            var isMyClass = false;
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].id === allAttempts[i].studentId && myClassIds.indexOf(studentAccounts[j].classId) !== -1) { isMyClass = true; break; }
            }
            if (isMyClass) { totalAttempts++; avg += allAttempts[i].percentage; }
        }
        avg = totalAttempts > 0 ? avg / totalAttempts : 0;
        var h = '<div class="overview-cards">' +
            '<div class="overview-card classes"><div class="card-icon">&#127979;</div><div class="card-value">' + myClasses.length + '</div><div class="card-label">My Classes</div></div>' +
            '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + totalStudents + '</div><div class="card-label">Students</div></div>' +
            '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + totalAttempts + '</div><div class="card-label">Quizzes Taken</div></div>' +
            '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + avg.toFixed(0) + '%</div><div class="card-label">Average Score</div></div>' +
            '</div>';
        h += '<table><thead><tr><th>Class</th><th>Grade</th><th>Section</th><th>Students</th></tr></thead><tbody>';
        for (var i = 0; i < myClasses.length; i++) {
            var cl = myClasses[i];
            var count = 0;
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].classId === cl.id) count++;
            }
            h += '<tr><td>' + cl.name + '</td><td>' + cl.grade + '</td><td>' + cl.section + '</td><td>' + count + '</td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function editClass(cid) {
        var cl = null;
        for (var i = 0; i < classes.length; i++) { if (classes[i].id === cid) { cl = classes[i]; break; } }
        if (!cl) return;
        $("cmClassId").value = cl.id;
        $("cmName").value = cl.name;
        $("cmGrade").value = cl.grade;
        $("cmSection").value = cl.section;
        $("cmStudents").value = cl.students ? cl.students.join("\n") : "";
        $("classModalTitle").textContent = "Edit Class";
        $("classModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function deleteClass(cid) {
        if (!confirm("Delete this class?")) return;
        classes = classes.filter(function(c) { return c.id !== cid; });
        saveAll(); deleteFromFirestore("classes", cid); refreshClassViews();
    }

    function showCreateClassModal() {
        $("classForm").reset();
        $("cmClassId").value = "";
        $("classModalTitle").textContent = "Create New Class";
        $("classModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function saveClass(e) {
        e.preventDefault();
        var cid = $("cmClassId").value;
        var d = { id: cid || "CLASS-" + $("cmName").value.toUpperCase(), name: $("cmName").value, grade: parseInt($("cmGrade").value), section: $("cmSection").value, students: $("cmStudents").value.split("\n").filter(function(l) { return l.trim(); }) };
        if (cid) {
            var old = null;
            for (var i = 0; i < classes.length; i++) { if (classes[i].id === cid) { old = classes[i]; break; } }
            // Changing name/grade/section rewrites an existing class everywhere
            // it is referenced. Confirm — "meant to add a new class, edited an
            // existing one instead" is how CLASS-9A once became "10B".
            if (old && (old.name !== d.name || Number(old.grade) !== d.grade || String(old.section) !== d.section)) {
                if (!confirm("Change class " + old.name + " (Grade " + old.grade + ", Section " + old.section + ")\nto " + d.name + " (Grade " + d.grade + ", Section " + d.section + ")?\n\nThis edits the existing class. To add a new class, cancel and use \"+ Add Class\".")) return;
            }
            for (var j = 0; j < classes.length; j++) { if (classes[j].id === cid) { classes[j] = d; break; } }
        }
        else classes.push(d);
        saveAll(); pushClassToFirestore(d); closeModal(); refreshClassViews();
    }

    // Refresh whichever classes view is active after a class is created/edited/deleted.
    function refreshClassViews() {
        var role = Auth.getRole();
        if (role === "principal") renderPrincipalClasses();
        else renderClasses();
    }

    function renderQuestions() {
        var c = $("questionsTable");
        if (!c) return;
        var user = Auth.getUser();
        var mySubjects = (user && user.subjects) ? user.subjects : (user && user.subject ? [user.subject] : []);
        var st = ($("qbSearch").value || "").toLowerCase();
        var fs = $("qbFilterSubject").value;
        var fc = $("qbFilterChapter").value;
        var ft = $("qbFilterTopic").value;
        var fg = $("qbFilterGrade").value;
        var chapters = {};
        var topics = {};
        var f = [];
        for (var i = 0; i < questions.length; i++) {
            var q = questions[i];
            var ok = true;
            if (mySubjects.length > 0 && mySubjects.indexOf(q.subject) === -1) ok = false;
            if (st && (q.text || q.question || "").toLowerCase().indexOf(st) === -1 && q.id.toLowerCase().indexOf(st) === -1) ok = false;
            if (fs && q.subject !== fs) ok = false;
            if (fc && q.chapter != parseInt(fc)) ok = false;
            if (ft && q.topic !== ft) ok = false;
            if (fg && q.grade !== parseInt(fg)) ok = false;
            if (ok) f.push(q);
            if (q.subject === (fs || (mySubjects.length === 1 ? mySubjects[0] : ""))) {
                if (q.chapter) chapters[q.chapter] = true;
                if (q.topic) topics[q.topic] = true;
            }
        }
        var chSelect = $("qbFilterChapter");
        var chVal = chSelect.value;
        var chHTML = '<option value="">All Chapters</option>';
        var chKeys = Object.keys(chapters).sort(function(a, b) { return Number(a) - Number(b); });
        for (var i = 0; i < chKeys.length; i++) {
            chHTML += '<option value="' + chKeys[i] + '"' + (chVal === chKeys[i] ? ' selected' : '') + '>Chapter ' + chKeys[i] + '</option>';
        }
        chSelect.innerHTML = chHTML;
        var tpSelect = $("qbFilterTopic");
        var tpVal = tpSelect.value;
        var tpHTML = '<option value="">All Topics</option>';
        var tpKeys = Object.keys(topics).sort();
        for (var i = 0; i < tpKeys.length; i++) {
            tpHTML += '<option value="' + tpKeys[i].replace(/"/g, '&quot;') + '"' + (tpVal === tpKeys[i] ? ' selected' : '') + '>' + tpKeys[i] + '</option>';
        }
        tpSelect.innerHTML = tpHTML;
        if (f.length === 0) { c.innerHTML = "<p>No questions found.</p>"; return; }
        var h = '<table><thead><tr><th>ID</th><th>Subject</th><th>Ch</th><th>Topic</th><th>Difficulty</th><th>Actions</th></tr></thead><tbody>';
        for (var i = 0; i < f.length; i++) {
            var q = f[i];
            h += '<tr><td>' + q.id + '</td><td>' + q.subject + '</td><td>' + q.chapter + '</td><td>' + q.topic + '</td><td>' + q.difficulty + '</td><td><button onclick="editQuestion(\'' + q.id + '\')" class="action-btn">Edit</button> <button onclick="deleteQuestion(\'' + q.id + '\')" class="action-btn danger">Delete</button></td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function filterQuestions() { renderQuestions(); }

    function showAddQuestionModal() {
        $("questionForm").reset();
        $("qmQuestionId").value = "";
        $("qmModalTitle").textContent = "Add Question";
        $("questionModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function editQuestion(qid) {
        var q = null;
        for (var i = 0; i < questions.length; i++) { if (questions[i].id === qid) { q = questions[i]; break; } }
        if (!q) return;
        $("qmQuestionId").value = q.id;
        $("qmSubject").value = q.subject;
        $("qmGrade").value = q.grade;
        $("qmChapter").value = q.chapter;
        $("qmTopic").value = q.topic;
        $("qmDifficulty").value = q.difficulty;
        $("qmText").value = q.text || q.question || "";
        $("qmExplanation").value = q.explanation || "";
        $("qmOptionA").value = q.options[0];
        $("qmOptionB").value = q.options[1];
        $("qmOptionC").value = q.options[2];
        $("qmOptionD").value = q.options[3];
        $("qmAnswer").value = q.answer;
        $("qmMedia").value = q.media || "";
        $("qmModalTitle").textContent = "Edit Question";
        $("questionModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    // Question-bank writes (add, edit, delete, Excel import) stay inside
    // the teacher's own subjects. The principal, signed-out sessions
    // (tests, direct open) and teacher records without subjects keep
    // full access, matching the read filter's "own subjects, else all"
    // rule.
    function qbWriteAllowed(subject) {
        var role = Auth.getRole();
        var user = Auth.getUser();
        if (!user || role === "principal") return true;
        if (role !== "teacher" && role !== "classteacher") return true;
        var subs = user.subjects || [];
        if (subs.length === 0) return true;
        return subs.indexOf(subject) !== -1;
    }

    function deleteQuestion(qid) {
        var delQ = null;
        for (var i = 0; i < questions.length; i++) { if (questions[i].id === qid) { delQ = questions[i]; break; } }
        if (delQ && !qbWriteAllowed(delQ.subject)) {
            alert("You can only delete questions from your own subjects.");
            return;
        }
        if (!confirm("Delete this question?")) return;
        questions = questions.filter(function(q) { return q.id !== qid; });
        saveAll(); deleteFromFirestore("questions", qid); renderQuestions();
    }

    function saveQuestion(e) {
        e.preventDefault();
        var id = $("qmQuestionId").value;
        var d = { id: id || "Q-" + Date.now(), subject: $("qmSubject").value, grade: parseInt($("qmGrade").value), chapter: $("qmChapter").value, topic: $("qmTopic").value, type: "mcq", text: $("qmText").value, options: [$("qmOptionA").value, $("qmOptionB").value, $("qmOptionC").value, $("qmOptionD").value], answer: $("qmAnswer").value, explanation: $("qmExplanation").value, difficulty: $("qmDifficulty").value, media: $("qmMedia").value || null };
        if (!qbWriteAllowed(d.subject)) {
            alert("You can only add or edit questions in your own subjects.");
            return;
        }
        if (id) {
            for (var i = 0; i < questions.length; i++) {
                if (questions[i].id === id) {
                    if (!qbWriteAllowed(questions[i].subject)) {
                        alert("You can only edit questions from your own subjects.");
                        return;
                    }
                    questions[i] = d;
                    break;
                }
            }
        } else questions.push(d);
        saveAll(); pushQuestionToFirestore(d); closeModal(); renderQuestions();
    }

    function renderAssignments() {
        var c = $("assignmentsList");
        if (!c) return;
        var user = Auth.getUser();
        var cs = (user && user.classSubjects) ? user.classSubjects : {};
        var myClassIds = (user && user.classes) ? user.classes : [];
        var my = [];
        for (var i = 0; i < assignments.length; i++) {
            var a = assignments[i];
            var match = false;
            if (Object.keys(cs).length > 0) {
                var subs = cs[a.classId];
                if (subs && subs.indexOf(a.subject) !== -1) match = true;
            } else {
                var matchClass = myClassIds.length === 0 || myClassIds.indexOf(a.classId) !== -1;
                if (matchClass) match = true;
            }
            if (match) my.push(a);
        }
        if (my.length === 0) { c.innerHTML = "<p>No assignments for your classes/subjects.</p>"; return; }
        var h = '<table><thead><tr><th>Title</th><th>Subject</th><th>Class</th><th>Chapter</th><th>Due Date</th><th>Questions</th><th>Actions</th></tr></thead><tbody>';
        for (var i = 0; i < my.length; i++) {
            var a = my[i], cl = null;
            for (var j = 0; j < classes.length; j++) { if (classes[j].id === a.classId) { cl = classes[j]; break; } }
            var validCount = 0;
            for (var q = 0; q < a.questions.length; q++) {
                for (var r = 0; r < questions.length; r++) { if (questions[r].id === a.questions[q]) { validCount++; break; } }
            }
            var chInfo = a.chapter ? ("Ch " + a.chapter) : "All";
            if (a.topic) chInfo += " — " + (a.topic.length > 30 ? a.topic.substring(0, 30) + "..." : a.topic);
            h += '<tr><td>' + a.title + '</td><td>' + a.subject + '</td><td>' + (cl ? cl.name : "N/A") + '</td><td style="font-size:12px;">' + chInfo + '</td><td>' + a.dueDate + '</td><td>' + validCount + ' / ' + a.questions.length + '</td><td><button onclick="editAssignment(\'' + a.id + '\')" class="action-btn">Edit</button> <button onclick="showAssignmentStatus(\'' + a.id + '\')" class="action-btn">Status</button> <button onclick="deleteAssignment(\'' + a.id + '\')" class="action-btn danger">Delete</button></td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function showAssignmentStatus(aid) {
        var panel = $("assignmentStatusPanel");
        if (!panel) return;
        refreshAttemptsFromFirestore(function() {
            var a = null;
            for (var i = 0; i < assignments.length; i++) { if (assignments[i].id === aid) { a = assignments[i]; break; } }
            if (!a) { panel.style.display = "none"; return; }
            var cl = null;
            for (var j = 0; j < classes.length; j++) { if (classes[j].id === a.classId) { cl = classes[j]; break; } }
            var classStudents = [];
            for (var i = 0; i < studentAccounts.length; i++) {
                if (studentAccounts[i].classId === a.classId) classStudents.push(studentAccounts[i]);
            }
            var attempted = {};
            for (var i = 0; i < allAttempts.length; i++) {
                var att = allAttempts[i];
                if (att.assignmentId === aid && att.studentId) attempted[att.studentId] = att;
            }
            var html = '<button class="mode-back-btn" onclick="hideAssignmentStatus()">&#8592; Back to Assignments</button>';
            html += '<h3>' + a.title + ' — ' + a.subject + '</h3>';
            html += '<p>Class: ' + (cl ? cl.name : "N/A") + ' &bull; Due: ' + a.dueDate + ' &bull; Questions: ' + a.questions.length + '</p>';
            html += '<div class="overview-cards">';
            html += '<div class="overview-card quizzes"><div class="card-icon">&#9989;</div><div class="card-value">' + Object.keys(attempted).length + '</div><div class="card-label">Attempted</div></div>';
            html += '<div class="overview-card students"><div class="card-icon">&#9203;</div><div class="card-value">' + Math.max(0, classStudents.length - Object.keys(attempted).length) + '</div><div class="card-label">Not Attempted</div></div>';
            html += '<div class="overview-card average"><div class="card-icon">&#128100;</div><div class="card-value">' + classStudents.length + '</div><div class="card-label">Total Students</div></div>';
            html += '</div>';
            html += '<table class="history-table"><thead><tr><th>Student</th><th>Status</th><th>Score</th><th>%</th><th>Date</th></tr></thead><tbody>';
            for (var i = 0; i < classStudents.length; i++) {
                var s = classStudents[i];
                var att = attempted[s.id];
                if (att) {
                    var cls = att.percentage >= 70 ? "color:var(--success)" : att.percentage >= 50 ? "color:var(--accent)" : "color:var(--error)";
                    html += '<tr><td>' + s.id + ' - ' + (s.name || "N/A") + '</td><td><span style="color:var(--success);">&#9989; Attempted</span></td><td>' + att.score + '/' + att.total + '</td><td style="' + cls + ';font-weight:700;">' + att.percentage + '%</td><td>' + new Date(att.timestamp).toLocaleDateString() + '</td></tr>';
                } else {
                    html += '<tr><td>' + s.id + ' - ' + (s.name || "N/A") + '</td><td><span style="color:var(--error);">&#9203; Not Attempted</span></td><td>-</td><td>-</td><td>-</td></tr>';
                }
            }
            html += '</tbody></table>';
            panel.innerHTML = html;
            panel.style.display = "block";
        });
    }

    function hideAssignmentStatus() {
        var panel = $("assignmentStatusPanel");
        if (panel) panel.style.display = "none";
    }

    var ebGenerated = [];
    var ebPresetQuestions = null;
    var ebPresetTime = 60;
    var ebPresetSubject = null;
    var amBlueprintRows = ["amRowSubject", "amRowChapter", "amRowTopic", "amRowCount", "amRowDifficulty", "amRowCognitive", "amRowFormat"];

    // Exam-generated papers skip the blueprint form: hide the ratio/chapter
    // rows, show a locked-paper summary, and relabel the submit button.
    function setAssignmentExamMode(on, count, mins) {
        for (var i = 0; i < amBlueprintRows.length; i++) {
            var el = $(amBlueprintRows[i]);
            if (el && el.style) el.style.display = on ? "none" : "";
        }
        var sum = $("amExamSummary");
        if (sum && sum.style) {
            sum.style.display = on ? "block" : "none";
            if (on) sum.innerHTML = "&#128203; <strong>" + count + " questions</strong> &bull; " + (mins || 60) + " minutes &bull; paper locked by the Exam Builder &mdash; pick class, title, and due date.";
        }
        var btn = $("amSubmitBtn");
        if (btn) btn.textContent = on ? "Assign to Students" : "Save Assignment";
    }

    function showCreateAssignmentModal(keepPreset) {
        if (!keepPreset) { ebPresetQuestions = null; ebPresetTime = 60; ebPresetSubject = null; }
        $("assignmentForm").reset();
        $("amAssignmentId").value = "";
        $("amModalTitle").textContent = "Create Assignment";
        var dt = ExamEngine.DEFAULT_TARGETS;
        $("amDiffEasy").value = dt.difficulty.easy;
        $("amDiffMedium").value = dt.difficulty.medium;
        $("amDiffHard").value = dt.difficulty.hard;
        $("amK").value = dt.cognitive.k;
        $("amU").value = dt.cognitive.u;
        $("amA").value = dt.cognitive.a;
        $("amStraight").value = dt.format.straight;
        $("amScenario").value = dt.format.scenario;
        $("amQuestionCount").value = 20;
        $("amPreviewList").innerHTML = "";
        $("amAvailableCount").textContent = "0";
        $("amDiffMsg").textContent = "";
        var fromExam = keepPreset && ebPresetQuestions && ebPresetQuestions.length > 0;
        $("amModalTitle").textContent = fromExam ? "Assign Exam to Students" : "Create Assignment";
        setAssignmentExamMode(fromExam, fromExam ? ebPresetQuestions.length : 0, ebPresetTime);
        $("amChapter").required = !fromExam;
        $("amQuestionCount").disabled = !!fromExam;
        if (fromExam) $("amQuestionCount").value = ebPresetQuestions.length;
        var user = Auth.getUser();
        var cs = (user && user.classSubjects) ? user.classSubjects : {};
        var myClassIds = (user && user.classes) ? user.classes : [];
        var csEl = $("amClass");
        csEl.innerHTML = '<option value="">Select a class</option>';
        for (var i = 0; i < classes.length; i++) {
            if (Object.keys(cs).length > 0) {
                if (cs[classes[i].id]) csEl.innerHTML += '<option value="' + classes[i].id + '">' + classes[i].name + '</option>';
            } else if (myClassIds.length === 0 || myClassIds.indexOf(classes[i].id) !== -1) {
                csEl.innerHTML += '<option value="' + classes[i].id + '">' + classes[i].name + '</option>';
            }
        }
        if (fromExam && ebPresetSubject) $("amSubject").value = ebPresetSubject;
        updateAssignmentSubjects();
        updateAssignmentTopics();
        if (fromExam) {
            var ratioMap = [["ebK", "amK"], ["ebU", "amU"], ["ebA", "amA"], ["ebEasy", "amDiffEasy"], ["ebMedium", "amDiffMedium"], ["ebHard", "amDiffHard"], ["ebStraight", "amStraight"], ["ebScenario", "amScenario"]];
            for (var r = 0; r < ratioMap.length; r++) {
                var srcEl = $(ratioMap[r][0]);
                if (srcEl) $(ratioMap[r][1]).value = srcEl.value;
            }
            $("amAvailableCount").textContent = ebPresetQuestions.length;
            $("amDiffMsg").textContent = "Balanced ratios were set by the Exam Builder.";
            $("amDiffMsg").style.color = "";
        }
        $("assignmentModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function updateAssignmentSubjects() {
        var user = Auth.getUser();
        var cs = (user && user.classSubjects) ? user.classSubjects : {};
        var selClass = $("amClass").value;
        var subSel = $("amSubject");
        var current = subSel.value;
        var allowed = [];
        if (selClass && cs[selClass]) allowed = cs[selClass];
        else if (user && user.subjects) allowed = user.subjects;
        for (var i = 0; i < subSel.options.length; i++) {
            var opt = subSel.options[i];
            if (!opt.value) continue;
            opt.style.display = (allowed.length === 0 || allowed.indexOf(opt.value) !== -1) ? "" : "none";
        }
        if (allowed.indexOf(current) === -1 && allowed.length > 0) subSel.value = allowed[0];
        updateAssignmentTopics();
    }

    function updateAssignmentTopics() {
        var sub = $("amSubject").value;
        var chapterSel = $("amChapter");
        var topicSel = $("amTopic");
        var currentChapter = chapterSel.value;
        var currentTopic = topicSel.value;
        chapterSel.innerHTML = '<option value="">Select chapter</option>';
        topicSel.innerHTML = '<option value="">All topics</option>';
        if (!sub || !subjectsData[sub]) { $("amAvailableCount").textContent = "0"; return; }
        var chapters = subjectsData[sub].chapters || [];
        for (var i = 0; i < chapters.length; i++) {
            chapterSel.innerHTML += '<option value="' + chapters[i].num + '">Ch ' + chapters[i].num + ': ' + chapters[i].title + '</option>';
        }
        if (currentChapter) chapterSel.value = currentChapter;
        var chNum = parseInt(chapterSel.value);
        if (!isNaN(chNum)) {
            for (var i = 0; i < chapters.length; i++) {
                if (chapters[i].num === chNum && chapters[i].topics) {
                    for (var j = 0; j < chapters[i].topics.length; j++) {
                        topicSel.innerHTML += '<option value="' + chapters[i].topics[j] + '">' + chapters[i].topics[j] + '</option>';
                    }
                    break;
                } else if (chapters[i].num === chNum) {
                    var seenTopics = {};
                    for (var qj = 0; qj < questions.length; qj++) {
                        var tq = questions[qj];
                        if (tq.subject === sub && tq.chapter == chNum && tq.topic && !seenTopics[tq.topic]) {
                            seenTopics[tq.topic] = true;
                            topicSel.innerHTML += '<option value="' + tq.topic + '">' + tq.topic + '</option>';
                        }
                    }
                    break;
                }
            }
        }
        if (currentTopic) topicSel.value = currentTopic;
        updateAssignmentAvailableCount();
    }

    function getAvailableAssignmentQuestions() {
        var sub = $("amSubject").value;
        var chNum = parseInt($("amChapter").value);
        var topic = $("amTopic").value;
        var result = [];
        for (var i = 0; i < questions.length; i++) {
            var q = questions[i];
            if (q.subject !== sub) continue;
            if (!isNaN(chNum) && q.chapter != chNum) continue;
            if (topic && q.topic !== topic) continue;
            result.push(q);
        }
        return result;
    }

    function updateAssignmentAvailableCount() {
        var available = getAvailableAssignmentQuestions();
        $("amAvailableCount").textContent = available.length;
        var el = $("amDiffMsg");
        var count = parseInt($("amQuestionCount").value) || 0;
        if (available.length === 0) {
            el.textContent = "No questions match the selected criteria.";
            el.style.color = "var(--error,#ef4444)";
            return;
        }
        if (count > available.length) {
            el.textContent = "Warning: only " + available.length + " questions match. Will select all.";
            el.style.color = "var(--error,#ef4444)";
            return;
        }
        var bp = amReadBlueprint();
        if (bp.chapters.length === 0 || bp.total <= 0) { el.textContent = ""; el.style.color = ""; return; }
        var shortages = ExamEngine.checkFeasibility(bp, available);
        if (shortages.length) {
            el.textContent = "Not feasible: " + shortages.join(" | ");
            el.style.color = "var(--error,#ef4444)";
        } else {
            el.textContent = "";
            el.style.color = "";
        }
    }

    // Same blueprint shape the Exam Builder reads: chapter ToS, cognitive,
    // difficulty, format. Each ratio group is normalized to 100%.
    function amReadBlueprint() {
        var dt = ExamEngine.DEFAULT_TARGETS;
        function normTriple(a, b, c, fallback) {
            var va = parseInt($(a).value, 10) || 0;
            var vb = parseInt($(b).value, 10) || 0;
            var vc = parseInt($(c).value, 10) || 0;
            if (va + vb + vc <= 0) { va = fallback[0]; vb = fallback[1]; vc = fallback[2]; }
            return ExamEngine.normalizeToSAlloc([va, vb, vc]);
        }
        function normPair(a, b, fallback) {
            var va = parseInt($(a).value, 10) || 0;
            var vb = parseInt($(b).value, 10) || 0;
            if (va + vb <= 0) { va = fallback[0]; vb = fallback[1]; }
            return ExamEngine.normalizeToSAlloc([va, vb]);
        }
        var chNum = parseInt($("amChapter").value, 10);
        var cog = normTriple("amK", "amU", "amA", [dt.cognitive.k, dt.cognitive.u, dt.cognitive.a]);
        var diff = normTriple("amDiffEasy", "amDiffMedium", "amDiffHard", [dt.difficulty.easy, dt.difficulty.medium, dt.difficulty.hard]);
        var fmt = normPair("amStraight", "amScenario", [dt.format.straight, dt.format.scenario]);
        return {
            total: parseInt($("amQuestionCount").value, 10) || 0,
            chapters: isNaN(chNum) ? [] : [{ chapter: chNum, pct: 100 }],
            cognitive: { k: cog[0], u: cog[1], a: cog[2] },
            difficulty: { easy: diff[0], medium: diff[1], hard: diff[2] },
            format: { straight: fmt[0], scenario: fmt[1] }
        };
    }

    function autoSelectAssignmentQuestions() {
        var available = getAvailableAssignmentQuestions();
        var bp = amReadBlueprint();
        if (bp.chapters.length === 0 || bp.total <= 0 || available.length === 0) return [];
        if (bp.format.straight >= 100) available = available.filter(function(q) { return ExamEngine.normFormat(q) === "straight"; });
        else if (bp.format.scenario >= 100) available = available.filter(function(q) { return ExamEngine.normFormat(q) === "scenario"; });
        if (available.length === 0) return [];
        return ExamEngine.selectForBlueprint(bp, available, 150);
    }

    function previewAssignmentQuestions() {
        var selected = [];
        if (ebPresetQuestions && ebPresetQuestions.length > 0) {
            for (var p = 0; p < ebPresetQuestions.length; p++) {
                for (var pj = 0; pj < questions.length; pj++) {
                    if (questions[pj].id === ebPresetQuestions[p]) { selected.push(questions[pj]); break; }
                }
            }
        } else {
            selected = autoSelectAssignmentQuestions();
        }
        var c = $("amPreviewList");
        if (selected.length === 0) { c.innerHTML = "<p>No questions match the criteria.</p>"; return; }
        var picked = selected;
        selected = dedupeSelection(selected);
        var h = '<div style="font-size:12px;">';
        h += similarityNoteHtml(picked, selected);
        for (var i = 0; i < selected.length; i++) {
            var q = selected[i];
            var txt = (q.text || q.question || "").substring(0, 80);
            var diffColor = q.difficulty === "easy" ? "#22c55e" : (q.difficulty === "medium" ? "#f59e0b" : "#ef4444");
            h += '<div style="padding:4px 8px;border-bottom:1px solid var(--border);display:flex;gap:8px;align-items:center;">';
            h += '<span style="color:' + diffColor + ';font-weight:700;font-size:11px;">' + q.difficulty.charAt(0).toUpperCase() + '</span>';
            h += '<span style="font-weight:600;">' + q.id + '</span>';
            h += '<span style="flex:1;color:var(--text-muted);">' + txt + '...</span>';
            h += '</div>';
        }
        h += '</div>';
        c.innerHTML = h;
    }

    // Assignments belong to the teacher who created them: only the
    // owner (or the principal) may edit or delete. Records saved before
    // owners existed carry no createdBy and stay open on purpose, so
    // existing shared work is never stranded.
    function assignmentOwnedByMe(a) {
        var role = Auth.getRole();
        var user = Auth.getUser();
        if (!user || role === "principal") return true;
        if (role !== "teacher" && role !== "classteacher") return true;
        if (!a || !a.createdBy) return true;
        return a.createdBy === user.id;
    }

    function editAssignment(aid) {
        var a = null;
        for (var i = 0; i < assignments.length; i++) { if (assignments[i].id === aid) { a = assignments[i]; break; } }
        if (!a) return;
        if (!assignmentOwnedByMe(a)) {
            alert("That assignment belongs to the teacher who created it - you can only edit your own.");
            return;
        }
        $("amAssignmentId").value = a.id;
        $("amTitleInput").value = a.title;
        $("amSubject").value = a.subject;
        $("amClass").value = a.classId;
        $("amDueDate").value = a.dueDate;
        $("amQuestionCount").value = a.questions ? a.questions.length : 20;
        $("amQuestionCount").disabled = !!a.fromExam;
        $("amChapter").required = !a.fromExam;
        $("amModalTitle").textContent = a.fromExam ? "Edit Exam Assignment" : "Edit Assignment";
        setAssignmentExamMode(!!a.fromExam, a.questions ? a.questions.length : 0, a.timeLimit || 60);
        if (a.chapter) $("amChapter").value = a.chapter;
        if (a.topic) $("amTopic").value = a.topic;
        var dt = ExamEngine.DEFAULT_TARGETS;
        $("amDiffEasy").value = a.difficulty ? (a.difficulty.easy || 30) : dt.difficulty.easy;
        $("amDiffMedium").value = a.difficulty ? (a.difficulty.medium || 40) : dt.difficulty.medium;
        $("amDiffHard").value = a.difficulty ? (a.difficulty.hard || 30) : dt.difficulty.hard;
        if (a.cognitive) {
            $("amK").value = a.cognitive.k;
            $("amU").value = a.cognitive.u;
            $("amA").value = a.cognitive.a;
        } else {
            $("amK").value = dt.cognitive.k;
            $("amU").value = dt.cognitive.u;
            $("amA").value = dt.cognitive.a;
        }
        if (a.format) {
            $("amStraight").value = a.format.straight;
            $("amScenario").value = a.format.scenario;
        } else if (a.mode === "straight") {
            $("amStraight").value = 100; $("amScenario").value = 0;
        } else if (a.mode === "scenario") {
            $("amStraight").value = 0; $("amScenario").value = 100;
        } else if (a.mode === "mixed") {
            $("amStraight").value = 70; $("amScenario").value = 30;
        } else {
            $("amStraight").value = dt.format.straight;
            $("amScenario").value = dt.format.scenario;
        }
        var user = Auth.getUser();
        var cs = (user && user.classSubjects) ? user.classSubjects : {};
        var myClassIds = (user && user.classes) ? user.classes : [];
        var csEl = $("amClass");
        csEl.innerHTML = '<option value="">Select a class</option>';
        for (var i = 0; i < classes.length; i++) {
            if (Object.keys(cs).length > 0) {
                if (cs[classes[i].id]) csEl.innerHTML += '<option value="' + classes[i].id + '">' + classes[i].name + '</option>';
            } else if (myClassIds.length === 0 || myClassIds.indexOf(classes[i].id) !== -1) {
                csEl.innerHTML += '<option value="' + classes[i].id + '">' + classes[i].name + '</option>';
            }
        }
        updateAssignmentSubjects();
        updateAssignmentTopics();
        previewAssignmentQuestions();
        $("assignmentModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function deleteAssignment(aid) {
        var delA = null;
        for (var i = 0; i < assignments.length; i++) { if (assignments[i].id === aid) { delA = assignments[i]; break; } }
        if (delA && !assignmentOwnedByMe(delA)) {
            alert("That assignment belongs to the teacher who created it - you can only delete your own.");
            return;
        }
        if (!confirm("Delete this assignment?")) return;
        assignments = assignments.filter(function(a) { return a.id !== aid; });
        saveAll(); deleteFromFirestore("assignments", aid); renderAssignments();
    }

    function saveAssignment(e) {
        e.preventDefault();
        var id = $("amAssignmentId").value;
        var existing = null;
        if (id) { for (var i = 0; i < assignments.length; i++) { if (assignments[i].id === id) { existing = assignments[i]; break; } } }
        if (existing && !assignmentOwnedByMe(existing)) {
            alert("That assignment belongs to the teacher who created it - you can only edit your own.");
            return;
        }
        function resolveByIds(ids) {
            var out = [];
            for (var i = 0; i < ids.length; i++) {
                for (var j = 0; j < questions.length; j++) {
                    if (questions[j].id === ids[i]) { out.push(questions[j]); break; }
                }
            }
            return out;
        }
        var selected = [];
        var fromExam = false;
        if (ebPresetQuestions && ebPresetQuestions.length > 0) {
            selected = resolveByIds(ebPresetQuestions);
            fromExam = true;
        } else if (existing && existing.fromExam && existing.questions && existing.questions.length > 0) {
            selected = resolveByIds(existing.questions);
            fromExam = true;
        }
        if (selected.length === 0) { selected = autoSelectAssignmentQuestions(); fromExam = false; }
        if (selected.length === 0) { alert("No questions match the selected criteria."); return; }
        var deduped = dedupeSelection(selected);
        if (deduped.length !== selected.length) {
            console.warn("Assignment " + ($("amTitleInput").value || "") + ": removed " +
                (selected.length - deduped.length) + " similar question(s).");
            selected = deduped;
        }
        var sel = [];
        for (var i = 0; i < selected.length; i++) sel.push(selected[i].id);
        var bp = amReadBlueprint();
        var mode = bp.format.straight >= 100 ? "straight" : (bp.format.scenario >= 100 ? "scenario" : "mixed");
        var timeLimit = 60;
        if (fromExam && ebPresetQuestions && ebPresetQuestions.length > 0) timeLimit = ebPresetTime;
        else if (existing && existing.timeLimit) timeLimit = existing.timeLimit;
        var d = { id: id || "ASSIGN-" + Date.now(), title: $("amTitleInput").value, subject: $("amSubject").value, classId: $("amClass").value, dueDate: $("amDueDate").value, questions: sel, chapter: $("amChapter").value || null, topic: $("amTopic").value || null, count: sel.length, difficulty: bp.difficulty, cognitive: bp.cognitive, format: bp.format, mode: mode, timeLimit: timeLimit, createdBy: existing && existing.createdBy ? existing.createdBy : (Auth.getUser() ? Auth.getUser().id : "unknown"), createdAt: new Date().toISOString() };
        if (fromExam) d.fromExam = true;
        if (id) { for (var i = 0; i < assignments.length; i++) { if (assignments[i].id === id) { assignments[i] = d; break; } } }
        else assignments.push(d);
        ebPresetQuestions = null;
        ebPresetTime = 60;
        ebPresetSubject = null;
        saveAll(); pushAssignmentToFirestore(d); closeModal(); renderAssignments();
    }

    function ebSetStatus(msg, ok, pfx) {
        var el = $((pfx || "eb") + "Status");
        if (!el) return;
        el.textContent = msg;
        el.style.color = ok ? "var(--success)" : "var(--error)";
    }

    // Same rule as the assignment modal: teacher's own subjects, else all.
    function ebTeacherSubjects() {
        var user = Auth.getUser();
        var allowed = (user && user.subjects) ? user.subjects : [];
        var out = [];
        for (var s in subjectsData) {
            if (allowed.length === 0 || allowed.indexOf(s) !== -1) out.push(s);
        }
        return out;
    }

    function ebRenderChapters(subject, pfx) {
        pfx = pfx || "eb";
        var box = $(pfx + "Chapters");
        if (!box) return;
        var chapters = (subjectsData[subject] && subjectsData[subject].chapters) || [];
        var evenPct = chapters.length ? Math.round(100 / chapters.length) : 100;
        var h = "";
        for (var i = 0; i < chapters.length; i++) {
            var num = chapters[i].num;
            var count = 0;
            for (var j = 0; j < questions.length; j++) {
                if (questions[j].subject === subject && String(questions[j].chapter) === String(num)) count++;
            }
            var tos = ExamEngine.chapterToSPct(num) || evenPct;
            h += '<label style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-weight:normal;font-size:13px;">';
            h += '<input type="checkbox" id="' + pfx + 'Ch_' + num + '"' + (count > 0 ? "" : " disabled") + '>';
            h += '<span style="flex:1;">Ch ' + num + ' &mdash; ' + chapters[i].title + '</span>';
            h += '<span style="color:var(--text-muted);font-size:11px;">' + count + ' Qs</span>';
            h += '<span style="color:var(--text-muted);font-size:11px;">ToS %</span>';
            h += '<input type="number" id="' + pfx + 'Tos_' + num + '" value="' + tos + '" min="0" max="100" style="width:56px;padding:4px;border:1px solid var(--border);border-radius:4px;font-size:13px;">';
            h += '</label>';
        }
        box.innerHTML = h;
    }

    function showExamBuilder() {
        var subs = ebTeacherSubjects();
        var sel = $("ebSubject");
        if (sel) {
            var prev = sel.value;
            var h = "";
            for (var i = 0; i < subs.length; i++) h += '<option value="' + subs[i] + '">' + subs[i] + '</option>';
            sel.innerHTML = h;
            if (prev && subs.indexOf(prev) !== -1) sel.value = prev;
        }
        var subject = sel && sel.value ? sel.value : "Computer Science";
        ebRenderChapters(subject);
        ebGenerated = [];
        renderEbReview();
        ebSetStatus("Select chapters and ratios, then Check Feasibility.", true);
        $("examBuilderModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function ebSubjectChanged() {
        var sel = $("ebSubject");
        var subject = sel && sel.value ? sel.value : "Computer Science";
        ebRenderChapters(subject);
        ebGenerated = [];
        renderEbReview();
        ebSetStatus("Subject changed to " + subject + ". Select chapters, then Check Feasibility.", true);
    }

    function ebReadBlueprint(pfx) {
        pfx = pfx || "eb";
        var sel = $(pfx + "Subject");
        var subject = sel && sel.value ? sel.value : "Computer Science";
        var chapters = (subjectsData[subject] && subjectsData[subject].chapters) || [];
        var chSel = [];
        var pcts = [];
        for (var i = 0; i < chapters.length; i++) {
            var cb = $(pfx + "Ch_" + chapters[i].num);
            if (cb && cb.checked) {
                chSel.push(chapters[i].num);
                pcts.push(parseInt($(pfx + "Tos_" + chapters[i].num).value, 10) || 0);
            }
        }
        var norm = ExamEngine.normalizeToSAlloc(pcts);
        var bpCh = [];
        for (var j = 0; j < chSel.length; j++) bpCh.push({ chapter: chSel[j], pct: norm[j] });
        return {
            subject: subject,
            total: parseInt($(pfx + "Total").value, 10) || 0,
            timeLimit: parseInt($(pfx + "Time").value, 10) || 60,
            chapters: bpCh,
            cognitive: { k: parseInt($(pfx + "K").value, 10) || 0, u: parseInt($(pfx + "U").value, 10) || 0, a: parseInt($(pfx + "A").value, 10) || 0 },
            difficulty: { easy: parseInt($(pfx + "Easy").value, 10) || 0, medium: parseInt($(pfx + "Medium").value, 10) || 0, hard: parseInt($(pfx + "Hard").value, 10) || 0 },
            format: { straight: parseInt($(pfx + "Straight").value, 10) || 0, scenario: parseInt($(pfx + "Scenario").value, 10) || 0 }
        };
    }

    function ebPool(pfx) {
        var bp = ebReadBlueprint(pfx);
        var inCh = {};
        for (var i = 0; i < bp.chapters.length; i++) inCh[String(bp.chapters[i].chapter)] = true;
        var pool = [];
        for (var j = 0; j < questions.length; j++) {
            if (questions[j].subject === bp.subject && inCh[String(questions[j].chapter)]) pool.push(questions[j]);
        }
        return pool;
    }

    // Shared validate + feasibility check for both the Exam Builder modal
    // ("eb") and the Offline Exam tab ("oe").
    function checkPaperCore(pfx) {
        var bp = ebReadBlueprint(pfx);
        var errs = ExamEngine.validateBlueprint(bp);
        if (errs.length) return { ok: false, bp: bp, msg: errs.join(" ") };
        var pool = ebPool(pfx);
        var shortages = ExamEngine.checkFeasibility(bp, pool);
        if (shortages.length) return { ok: false, bp: bp, pool: pool, msg: "Not feasible (pool " + pool.length + "): " + shortages.join(" | ") };
        return { ok: true, bp: bp, pool: pool, msg: "Feasible — pool of " + pool.length + " questions can fill every ratio for " + bp.total + " questions." };
    }

    function ebCheck() {
        var r = checkPaperCore("eb");
        ebSetStatus(r.msg, r.ok);
        return r.ok;
    }

    function ebGenerate() {
        var r = checkPaperCore("eb");
        if (!r.ok) { ebSetStatus(r.msg, false); return; }
        var plan = ExamEngine.generateExamPlan(r.bp, r.pool, 250);
        if (!plan || plan.length === 0) { ebSetStatus("Could not generate a balanced paper. Adjust ratios or reduce total.", false); return; }
        ebGenerated = plan;
        ebPresetTime = r.bp.timeLimit;
        ebSetStatus("Generated " + plan.length + " of " + r.pool.length + " pool questions. Review below, then click Assign to Students.", true);
        renderEbReview();
    }

    function renderEbReview() {
        var box = $("ebReview");
        var createBtn = $("ebCreateBtn");
        if (!box) return;
        if (ebGenerated.length === 0) {
            box.style.display = "none";
            box.innerHTML = "";
            if (createBtn) createBtn.style.display = "none";
            return;
        }
        var h = '<label style="font-weight:normal;font-size:13px;">Generated Paper (' + ebGenerated.length + ' questions)</label>';
        h += '<div style="max-height:320px;overflow-y:auto;border:1px solid var(--border);border-radius:6px;">';
        for (var i = 0; i < ebGenerated.length; i++) {
            var q = ebGenerated[i];
            var txt = (q.text || q.question || "").substring(0, 90);
            var diffColor = q.difficulty === "easy" ? "#22c55e" : (q.difficulty === "medium" ? "#f59e0b" : "#ef4444");
            h += '<div style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid var(--border);font-size:12px;">';
            h += '<span style="width:24px;color:var(--text-muted);">' + (i + 1) + '.</span>';
            h += '<span style="color:' + diffColor + ';font-weight:700;width:14px;" title="' + q.difficulty + '">' + String(q.difficulty || "?").charAt(0).toUpperCase() + '</span>';
            h += '<span style="font-weight:600;width:78px;">' + q.id + '</span>';
            h += '<span style="flex:1;color:var(--text-muted);">' + txt + '...</span>';
            h += '<button type="button" onclick="ebMove(' + i + ',-1)" title="Move up" style="border:1px solid var(--border);background:#fff;border-radius:4px;cursor:pointer;padding:1px 7px;">&uarr;</button>';
            h += '<button type="button" onclick="ebMove(' + i + ',1)" title="Move down" style="border:1px solid var(--border);background:#fff;border-radius:4px;cursor:pointer;padding:1px 7px;">&darr;</button>';
            h += '<button type="button" onclick="ebDelete(' + i + ')" title="Remove" style="border:1px solid var(--border);background:#fff;border-radius:4px;cursor:pointer;padding:1px 7px;color:var(--error);">&times;</button>';
            h += '</div>';
        }
        h += '</div>';
        box.innerHTML = h;
        box.style.display = "block";
        if (createBtn) createBtn.style.display = "inline-block";
    }

    function ebMove(i, dir) {
        var j = i + dir;
        if (j < 0 || j >= ebGenerated.length) return;
        var t = ebGenerated[i];
        ebGenerated[i] = ebGenerated[j];
        ebGenerated[j] = t;
        renderEbReview();
    }

    function ebDelete(i) {
        ebGenerated.splice(i, 1);
        if (ebGenerated.length === 0) ebSetStatus("Paper is empty — generate again.", false);
        renderEbReview();
    }

    function ebUseAsAssignment() {
        if (ebGenerated.length === 0) { ebSetStatus("Generate a paper first.", false); return; }
        var ids = [];
        for (var i = 0; i < ebGenerated.length; i++) ids.push(ebGenerated[i].id);
        ebPresetQuestions = ids;
        var selEl = $("ebSubject");
        ebPresetSubject = selEl && selEl.value ? selEl.value : "Computer Science";
        closeModal();
        showCreateAssignmentModal(true);
    }

    // ---------------------------------------------------------------
    // Offline Exam tab: generates a printable Section A paper (HTML ->
    // browser print / Save as PDF). Pure builder + thin DOM glue so the
    // paper HTML stays testable without a browser.
    // ---------------------------------------------------------------
    var oeGenerated = [];
    var oeVersionsArr = [];   // [{ label: "A", questions: [...] }]
    var oeScans = [];         // scanned OMR sheets: { key, fileName, dataURL, res, roll, versionLabel, answers, multis, saved }
    var oeScanSeq = 0;
    var oeVersionIdx = 0;
    var oeBound = false;
    var oeCurrentExamId = ""; // saved exam (exams store) the current paper/key came from
    // OMR Check tab: the active answer key is session-only (re-enter or
    // Load from Saved Paper after a reload) so a stale key can never grade
    // sheets silently. Loading/generating a paper clears it: the paper's
    // own key is authoritative from that moment.
    var oeKey = [];           // "A".."D" or "" per question index
    var oeKeyText = "";       // raw text the key was parsed from
    var oeMarksPerQ = 0.5;    // marks per MCQ (0.5 -> 60 Qs = 30 marks)
    var oeCheckBound = false; // OMR Check tab event listeners bound once

    function oeStatus(msg, ok) { ebSetStatus(msg, ok, "oe"); }

    // Live totals: badge turns green exactly when the group reaches 100%.
    function oeBadge(id, total) {
        var el = $(id);
        if (!el) return;
        el.textContent = total + "%";
        el.className = "oe-badge " + (Math.abs(total - 100) < 0.05 ? "ok" : "bad");
    }

    function oeSum(ids) {
        var t = 0;
        for (var i = 0; i < ids.length; i++) {
            var el = $(ids[i]);
            if (el) t += Number(el.value) || 0;
        }
        return Math.round(t * 10) / 10;
    }

    function oeRatiosChanged() {
        oeBadge("oeCogTotal", oeSum(["oeK", "oeU", "oeA"]));
        oeBadge("oeDiffTotal", oeSum(["oeEasy", "oeMedium", "oeHard"]));
        oeBadge("oeFmtTotal", oeSum(["oeStraight", "oeScenario"]));
    }

    // ToS total across CHECKED chapters only (what the blueprint validates).
    function oeTosChanged() {
        var out = $("oeTosTotal");
        var box = $("oeChapters");
        if (!out || !box || !box.querySelectorAll) return;
        var cbs = box.querySelectorAll("input[type=checkbox]");
        var sel = 0;
        var total = 0;
        for (var i = 0; i < cbs.length; i++) {
            if (!cbs[i].checked) continue;
            sel++;
            var tosEl = $(cbs[i].id.replace("Ch_", "Tos_"));
            if (tosEl) total += Number(tosEl.value) || 0;
        }
        total = Math.round(total * 10) / 10;
        if (sel === 0) { out.textContent = "No chapters"; out.className = "oe-badge bad"; out.title = ""; return; }
        if (total === 0) { out.textContent = "ToS 0% (" + sel + " ch)"; out.className = "oe-badge bad"; out.title = ""; return; }
        out.textContent = "ToS " + total + "% (" + sel + " ch)";
        out.className = "oe-badge " + (total === 100 ? "ok" : "");
        out.title = total === 100 ? "" : "Will be scaled to 100% when the paper is generated";
    }

    function oeLiveUpdate() {
        oeRatiosChanged();
        oeTosChanged();
    }

    function oeSelectAll(on) {
        var box = $("oeChapters");
        if (!box || !box.querySelectorAll) return;
        var cbs = box.querySelectorAll("input[type=checkbox]");
        for (var i = 0; i < cbs.length; i++) if (!cbs[i].disabled) cbs[i].checked = !!on;
        oeTosChanged();
    }

    function oeInit() {
        var sel = $("oeSubject");
        if (!sel) return;
        if (!oeBound) {
            var tab = $("teacherOfflineExamTab");
            if (tab) {
                oeBound = true;
                tab.addEventListener("input", oeLiveUpdate);
                tab.addEventListener("change", oeLiveUpdate);
            }
        }
        oeRenderSaved(); // refresh saved-papers list each time the tab opens
        if (sel.options.length > 0) return; // tab DOM persists; init once
        var subs = ebTeacherSubjects();
        var h = "";
        for (var i = 0; i < subs.length; i++) h += '<option value="' + subs[i] + '">' + subs[i] + '</option>';
        sel.innerHTML = h;
        var subject = sel.value || "Computer Science";
        ebRenderChapters(subject, "oe");
        oeLiveUpdate();
        oeStatus("Select chapters and ratios, then Check Feasibility.", true);
    }

    function oeSubjectChanged() {
        var sel = $("oeSubject");
        var subject = sel && sel.value ? sel.value : "Computer Science";
        ebRenderChapters(subject, "oe");
        oeGenerated = [];
        oeVersionsArr = [];
        oeVersionIdx = 0;
        oeScanReset();
        oeRenderReview();
        oeTosChanged();
        oeStatus("Subject changed to " + subject + ". Select chapters, then Check Feasibility.", true);
    }

    function oeCheck() {
        var r = checkPaperCore("oe");
        oeStatus(r.msg, r.ok);
        return r.ok;
    }

    // ---------------------------------------------------------------
    // Saved papers (the stored answer key). Generate saves automatically;
    // this list loads a saved paper back after a reload so scanning can
    // grade against the EXACT key that was printed (regenerating would
    // reshuffle questions and never match the printed sheets).
    // ---------------------------------------------------------------

    // Snapshot of Offline Exam state (used by tests).
    function oeState() {
        return {
            generated: oeGenerated.length,
            versions: oeVersionsArr.length,
            versionIdx: oeVersionIdx,
            scans: oeScans.length,
            currentExamId: oeCurrentExamId
        };
    }

    // Restore a saved exam's paper + key into working state. Only the
    // meta inputs that exist are touched, so tests can drive it directly.
    function oeApplyExam(exam) {
        if (!exam || !exam.versions || !exam.versions.length) return false;
        oeVersionsArr = exam.versions;
        oeVersionIdx = 0;
        oeGenerated = exam.versions[0].questions || [];
        oeCurrentExamId = exam.id || "";
        oeClearPastedKey();
        var t = $("oeTitle"), c = $("oeClass"), tm = $("oeTime"), mk = $("oeMarks");
        if (t && exam.title) t.value = exam.title;
        if (c && exam.className) c.value = exam.className;
        if (tm && exam.time) tm.value = exam.time;
        if (mk && exam.marks) mk.value = exam.marks;
        oeScanReset();
        return true;
    }

    // Offline papers belong to the teacher who generated them: a subject
    // or class teacher only ever sees her own in the list and cannot
    // load, delete or borrow another teacher's key. Three cases stay
    // open on purpose - papers saved before owners existed carry no
    // ownerId (hiding them would strand work teachers already have), the
    // principal is meant to see the whole school, and with no signed-in
    // user (tests, direct file open) nothing is restricted.
    function oeExamVisible(ex) {
        var u = (typeof Auth !== "undefined" && Auth.getUser) ? Auth.getUser() : null;
        if (!u || u.role === "principal") return true;
        if (!ex || !ex.ownerId) return true;
        return ex.ownerId === u.id;
    }

    function oeLoadExam(id) {
        var ex = null, i;
        for (i = 0; i < (typeof exams !== "undefined" ? exams.length : 0); i++) {
            if (exams[i].id === id) { ex = exams[i]; break; }
        }
        if (!ex) { oeStatus("Saved paper not found — it may have been deleted.", false); return; }
        if (!oeExamVisible(ex)) { oeStatus("That saved paper belongs to another teacher - you can only open your own.", false); return; }
        if (!oeApplyExam(ex)) { oeStatus("That saved paper has no versions to grade against.", false); return; }
        var labels = [];
        for (i = 0; i < oeVersionsArr.length; i++) labels.push(oeVersionsArr[i].label);
        oeRenderReview();
        oeRenderSaved();
        var code = oePaperCode(ex.id);
        oeStatus('Loaded "' + (ex.title || "paper") + '"' + (code ? " (code " + code + ")" : "") + " — " + oeGenerated.length +
                 " MCQs, version" + (labels.length > 1 ? "s " : " ") + labels.join(", ") +
                 ". Key ready — upload filled sheets to grade.", true);
    }

    // "17/11/26 8:53 pm" — local date AND time, so two generations of the
    // same paper on the same day are still told apart. Written by hand
    // (not toLocaleString) so the format never depends on browser locale.
    function oeStamp(ms) {
        var d = new Date(Number(ms));
        if (isNaN(d.getTime())) return "";
        function p2(n) { return (n < 10 ? "0" : "") + n; }
        var hh = d.getHours(), ap = hh >= 12 ? "pm" : "am";
        hh = hh % 12; if (hh === 0) hh = 12;
        return p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + "/" + p2(d.getFullYear() % 100) +
            " " + hh + ":" + p2(d.getMinutes()) + " " + ap;
    }

    // Short paper code taken from the saved id (EXAM-<timestamp>-<4 chars>).
    // Printed on the paper/key header so a physical pile of papers can be
    // matched back to this exact saved record in the list below.
    function oePaperCode(id) {
        id = String(id === null || id === undefined ? "" : id);
        if (!id) return "";
        var i = id.lastIndexOf("-");
        var s = i >= 0 ? id.slice(i + 1) : id;
        return s ? s.toUpperCase() : "";
    }

    function oeRenderSaved() {
        var box = $("oeSavedList");
        if (!box) return;
        var list = [];
        for (var i = 0; i < (typeof exams !== "undefined" ? exams.length : 0); i++) {
            if (oeExamVisible(exams[i])) list.push(exams[i]);
        }
        list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        if (!list.length) {
            box.innerHTML = '<p class="oe-hint">No saved papers yet. Every Generate stores its paper + key here automatically.</p>';
            return;
        }
        var h = "";
        for (i = 0; i < list.length; i++) {
            var ex = list[i];
            var qCount = 0, vLabels = [];
            if (ex.versions && ex.versions.length) {
                for (var v = 0; v < ex.versions.length; v++) vLabels.push(ex.versions[v].label);
                qCount = (ex.versions[0].questions || []).length;
            }
            var when = ex.createdAt ? oeStamp(ex.createdAt) : "";
            var code = oePaperCode(ex.id);
            var on = ex.id === oeCurrentExamId;
            var viewing = (on && oeVersionsArr[oeVersionIdx])
                ? " &middot; <strong>viewing version " + oeEsc(oeVersionsArr[oeVersionIdx].label) + "</strong>"
                : "";
            h += '<div class="oe-saved-row' + (on ? " on" : "") + '">';
            h += '<span class="oe-saved-title">' + (on ? "&#9654; " : "") + oeEsc(ex.title || "Untitled paper") + '</span>';
            h += '<span class="oe-saved-meta">Class ' + oeEsc(ex.className || "-") + " &middot; " + qCount +
                 " MCQs &middot; version" + (vLabels.length > 1 ? "s " : " ") + oeEsc(vLabels.join(", ") || "?") +
                 (code ? ' &middot; <span class="oe-saved-code">code ' + oeEsc(code) + "</span>" : "") +
                 (when ? " &middot; " + when : "") + viewing + '</span>';
            h += '<span class="oe-saved-actions">';
            h += '<button type="button" class="action-btn secondary" onclick="oeLoadExam(\'' + ex.id + '\')">Load for grading</button>';
            h += '<button type="button" class="icon-btn" onclick="oeDeleteExam(\'' + ex.id + '\')" title="Delete saved paper">&times;</button>';
            h += '</span></div>';
        }
        box.innerHTML = h;
    }

    function oeDeleteExam(id) {
        var ex = null;
        for (var i = 0; i < (typeof exams !== "undefined" ? exams.length : 0); i++) {
            if (exams[i].id === id) { ex = exams[i]; break; }
        }
        if (!ex) { oeRenderSaved(); return; }
        if (!oeExamVisible(ex)) {
            oeRenderSaved();
            oeStatus("That saved paper belongs to another teacher - only its owner or the principal can delete it.", false);
            return;
        }
        if (!confirm('Delete saved paper "' + (ex.title || id) + '"?\n\nResults already saved from it are NOT affected.')) return;
        if (typeof deleteExam === "function") deleteExam(id);
        if (oeCurrentExamId === id) oeCurrentExamId = "";
        oeRenderSaved();
        oeStatus("Saved paper deleted. The paper open in the editor is unaffected.", true);
    }

    // Persist the generated exam (all versions, full question snapshots)
    // to IndexedDB + Firestore. Save failure never blocks printing — the
    // in-memory paper stays usable either way.
    function oeSaveExam(bp) {
        try {
            var meta = oeReadMeta();
            var exam = {
                id: "EXAM-" + Date.now() + "-" + Math.random().toString(36).substr(2, 4),
                title: meta.title,
                className: meta.className,
                subject: ($("oeSubject") && $("oeSubject").value) || "",
                time: meta.time,
                marks: meta.marks,
                total: bp ? bp.total : (oeGenerated.length || 0),
                blueprint: bp || null,
                versions: oeVersionsArr,
                createdAt: Date.now(),
                ownerId: (Auth.getUser() && Auth.getUser().id) || ""
            };
            if (typeof saveExam === "function") { saveExam(exam); oeCurrentExamId = exam.id; return true; }
        } catch (e) { if (typeof console !== "undefined") console.error("oeSaveExam:", e); }
        return false;
    }

    function oeGenerate() {
        var r = checkPaperCore("oe");
        if (!r.ok) { oeStatus(r.msg, false); return; }
        var vSel = $("oeVersions");
        var vCount = vSel ? (parseInt(vSel.value, 10) || 1) : 1;
        if (vCount < 1) vCount = 1;
        if (vCount > 9) vCount = 9;
        var versions = ExamEngine.generateVersions(r.bp, r.pool, vCount, 250);
        if (!versions || versions.length === 0) { oeStatus("Could not generate a balanced paper. Adjust ratios or reduce total.", false); return; }
        oeVersionsArr = versions;
        oeVersionIdx = 0;
        oeGenerated = versions[0].questions;
        oeScanReset();
        oeClearPastedKey();
        var saved = oeSaveExam(r.bp);
        oeRenderSaved();
        var labels = [];
        for (var i = 0; i < versions.length; i++) labels.push(versions[i].label);
        var msg = "Generated " + oeGenerated.length + " of " + r.pool.length + " pool questions";
        msg += versions.length > 1 ? " × " + versions.length + " versions (" + labels.join(", ") + ")" : " (version A)";
        var savedCode = saved ? oePaperCode(oeCurrentExamId) : "";
        msg += ". Review, then Print." + (saved
            ? " Saved locally" + (savedCode ? " (paper code " + savedCode + ")" : "") + "."
            : "");
        oeStatus(msg, true);
        oeRenderReview();
    }

    function oeSwitchVersion(i) {
        if (i < 0 || i >= oeVersionsArr.length) return;
        oeVersionIdx = i;
        oeGenerated = oeVersionsArr[i].questions;
        oeRenderReview();
        oeRenderSaved();
        oeStatus("Showing version " + oeVersionsArr[i].label + " (" + oeGenerated.length + " questions). Review, then Print.", true);
    }

    function oeRenderReview() {
        var box = $("oeReview");
        var printBtn = $("oePrintBtn");
        var keyBtn = $("oeKeyBtn");
        var omrBtn = $("oeOmrBtn");
        if (!box) return;
        if (oeGenerated.length === 0) {
            box.style.display = "none";
            box.innerHTML = "";
            if (printBtn) printBtn.style.display = "none";
            if (keyBtn) keyBtn.style.display = "none";
            if (omrBtn) omrBtn.style.display = "none";
            return;
        }
        var h = "";
        if (oeVersionsArr.length > 1) {
            h += '<div class="oe-versions">';
            for (var v = 0; v < oeVersionsArr.length; v++) {
                var on = v === oeVersionIdx;
                h += '<button type="button" class="oe-vbtn' + (on ? " on" : "") + '" onclick="oeSwitchVersion(' + v + ')">Version ' + oeVersionsArr[v].label + '</button>';
            }
            h += '</div>';
        }
        h += '<label style="font-weight:normal;font-size:13px;">Generated Paper (' + oeGenerated.length + ' questions' +
             (oeVersionsArr.length > 1 ? ', version ' + oeVersionsArr[oeVersionIdx].label : '') + ')</label>';
        h += '<div style="max-height:320px;overflow-y:auto;border:1px solid var(--border);border-radius:6px;">';
        for (var i = 0; i < oeGenerated.length; i++) {
            var q = oeGenerated[i];
            var txt = (q.question || q.text || "").substring(0, 90);
            var diffColor = q.difficulty === "easy" ? "#22c55e" : (q.difficulty === "medium" ? "#f59e0b" : "#ef4444");
            h += '<div style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid var(--border);font-size:12px;">';
            h += '<span style="width:24px;color:var(--text-muted);">' + (i + 1) + '.</span>';
            h += '<span style="color:' + diffColor + ';font-weight:700;width:14px;" title="' + q.difficulty + '">' + String(q.difficulty || "?").charAt(0).toUpperCase() + '</span>';
            h += '<span style="font-weight:600;width:78px;">' + q.id + '</span>';
            h += '<span style="flex:1;color:var(--text-muted);">' + txt + '...</span>';
            h += '<button type="button" onclick="oeMove(' + i + ',-1)" title="Move up" style="border:1px solid var(--border);background:#fff;border-radius:4px;cursor:pointer;padding:1px 7px;">&uarr;</button>';
            h += '<button type="button" onclick="oeMove(' + i + ',1)" title="Move down" style="border:1px solid var(--border);background:#fff;border-radius:4px;cursor:pointer;padding:1px 7px;">&darr;</button>';
            h += '<button type="button" onclick="oeDelete(' + i + ')" title="Remove" style="border:1px solid var(--border);background:#fff;border-radius:4px;cursor:pointer;padding:1px 7px;color:var(--error);">&times;</button>';
            h += '</div>';
        }
        h += '</div>';
        box.innerHTML = h;
        box.style.display = "block";
        if (printBtn) printBtn.style.display = "inline-block";
        if (keyBtn) keyBtn.style.display = "inline-block";
        if (omrBtn) omrBtn.style.display = "inline-block";
    }

    function oeMove(i, dir) {
        var j = i + dir;
        if (j < 0 || j >= oeGenerated.length) return;
        var t = oeGenerated[i];
        oeGenerated[i] = oeGenerated[j];
        oeGenerated[j] = t;
        oeRenderReview();
    }

    function oeDelete(i) {
        oeGenerated.splice(i, 1);
        if (oeGenerated.length === 0) oeStatus("Paper is empty — generate again.", false);
        oeRenderReview();
    }

    function oeEsc(s) {
        return String(s === null || s === undefined ? "" : s)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    // Pure: meta = { title, className, time, marks, date }
    // qs   = ordered question objects (straight first, scenario groups
    //        contiguous). Returns the full printable paper HTML string.
    // Layout: FBISE-style table (S# | Question | A | B | C | D) with a
    // scenario divider and SCENARIO#n label rows before each stimulus group.
    // The answer key is NOT included — it lives in oeBuildKeyHTML.
    function oeBuildPaperHTML(meta, qs) {
        meta = meta || {};
        qs = qs || [];
        var count = qs.length;
        var perQ = count > 0 ? (Number(meta.marks) || 0) / count : 0;
        var perQStr = String(Math.round(perQ * 100) / 100);

        function row(q, num) {
            var opts = q.options || [];
            var h = '<tr><td class="pq-n">' + num + '.</td><td class="pq-q">' +
                oeEsc(q.question || q.text || "");
            if (q.media) h += '<img class="pq-img" src="' + oeEsc(q.media) + '" alt="">';
            h += '</td>';
            for (var i = 0; i < 4; i++) h += '<td class="pq-c">' + (opts[i] === undefined ? "" : oeEsc(opts[i])) + '</td>';
            return h + '</tr>';
        }

        var h = '<div class="paper">';
        h += '<div class="paper-head">';
        h += '<div class="paper-school">IMSG I-14/3 ISLAMABAD</div>';
        h += '<div class="paper-title">' + oeEsc(meta.title || "Section A") + '</div>';
        h += '<div class="paper-meta">Class: ' + oeEsc(meta.className || "-") +
             ' &nbsp;|&nbsp; Time: ' + oeEsc(meta.time || "") + ' Minutes' +
             ' &nbsp;|&nbsp; Total Marks: ' + oeEsc(meta.marks === undefined ? "" : meta.marks) +
             (meta.code ? ' &nbsp;|&nbsp; Paper Code: ' + oeEsc(meta.code) : '') + '</div>';
        h += '<div class="paper-fields">Name: ______________________&nbsp;&nbsp; Roll No: ______________</div>';
        h += '</div>';
        if (meta.version) h += '<div class="paper-version">MCQs PAPER VERSION: ' + oeEsc(meta.version) + '</div>';
        h += '<div class="paper-note">Section A &mdash; ' + count + ' Multiple Choice Questions (' +
             perQStr + ' mark' + (perQStr === "1" ? "" : "s") + ' each). Select the correct answer for each question.</div>';
        h += '<div class="paper-sign"><span>Candidate Sign. ______________</span>' +
             '<span>Invigilator Sign. ______________</span></div>';

        h += '<table class="paper-table"><thead><tr>' +
             '<th class="pt-s">S #</th><th class="pt-q">Question</th>' +
             '<th>(A)</th><th>(B)</th><th>(C)</th><th>(D)</th></tr></thead><tbody>';

        var i = 0, num = 0, scenNo = 0, dividerDone = false;
        while (i < count) {
            var q = qs[i];
            if (ExamEngine.normFormat(q) === "scenario" && q.scenario_id) {
                var sid = q.scenario_id;
                var j = i;
                while (j < count && qs[j].scenario_id === sid) j++;
                scenNo++;
                if (!dividerDone) {
                    h += '<tr class="ps-div"><td colspan="6">STIMULUS/SITUATION/SCENARIO BASED MCQs</td></tr>';
                    dividerDone = true;
                }
                var stim = q.stimulus || q.scenario_stimulus || "";
                // One full-width cell (colspan=6): the scenario label sits
                // as a block line above the statement, so the stimulus gets
                // the entire row width instead of just the option columns.
                // Single row also keeps label+statement together across
                // page breaks.
                h += '<tr class="ps-head"><td colspan="6" class="ps-stim">' +
                     '<span class="ps-label">SCENARIO#' + scenNo +
                     ' (FOR QUESTIONS ' + (i + 1) + '&ndash;' + j + ')</span>' +
                     oeEsc(stim) + '</td></tr>';
                for (; i < j; i++) { num++; h += row(qs[i], num); }
            } else {
                i++; num++;
                h += row(q, num);
            }
        }
        h += '</tbody></table>';
        h += '</div>';
        return h;
    }

    // Pure: standalone answer-key page. Never embedded in the question
    // paper — printed as its own document via oePrintKey().
    function oeBuildKeyHTML(meta, qs) {
        meta = meta || {};
        qs = qs || [];
        var h = '<div class="paper paper-key-page">';
        h += '<div class="paper-head">';
        h += '<div class="paper-school">IMSG I-14/3 ISLAMABAD</div>';
        h += '<div class="paper-title">Answer Key &mdash; ' + oeEsc(meta.title || "Section A") +
             (meta.version ? ' (Version ' + oeEsc(meta.version) + ')' : '') + '</div>';
        h += '<div class="paper-meta">Class: ' + oeEsc(meta.className || "-") +
             ' &nbsp;|&nbsp; Total Marks: ' + oeEsc(meta.marks === undefined ? "" : meta.marks) +
             ' &nbsp;|&nbsp; Date: ' + oeEsc(meta.date || "") +
             (meta.code ? ' &nbsp;|&nbsp; Paper Code: ' + oeEsc(meta.code) : '') + '</div>';
        h += '</div>';
        h += '<div class="paper-note">Examiner copy &mdash; do not distribute with question papers.</div>';
        h += '<div class="paper-key">';
        h += '<div class="paper-key-grid">';
        for (var k = 0; k < qs.length; k++) {
            h += '<span class="paper-key-item">' + (k + 1) + '. ' + oeEsc(qs[k].answer || "?") + '</span>';
        }
        h += '</div></div>';
        h += '</div>';
        return h;
    }

    function oeReadMeta() {
        var labels = [];
        for (var i = 0; i < oeVersionsArr.length; i++) labels.push(oeVersionsArr[i].label);
        return {
            title: ($("oeTitle") && $("oeTitle").value) || "Section A",
            className: ($("oeClass") && $("oeClass").value) || "-",
            time: ($("oeTime") && $("oeTime").value) || 0,
            marks: ($("oeMarks") && $("oeMarks").value) || 0,
            version: (oeVersionsArr.length > 0 && oeVersionsArr[oeVersionIdx]) ? oeVersionsArr[oeVersionIdx].label : "",
            versionLabels: labels,
            code: oePaperCode(oeCurrentExamId),
            date: new Date().toLocaleDateString()
        };
    }

    function oePrintTo(html, fileName) {
        var area = $("printArea");
        if (!area) { oeStatus("Print container missing in page.", false); return; }
        area.innerHTML = html;
        var oldTitle = document.title;
        try {
            document.title = String(fileName).replace(/[\\\/:*?"<>|]/g, "");
            window.print();
        } finally {
            document.title = oldTitle;
        }
    }

    function oePrint() {
        if (oeGenerated.length === 0) { oeStatus("Generate a paper first.", false); return; }
        var meta = oeReadMeta();
        oePrintTo(oeBuildPaperHTML(meta, oeGenerated), meta.title + (meta.version ? " - Version " + meta.version : ""));
    }

    function oePrintKey() {
        if (oeGenerated.length === 0) { oeStatus("Generate a paper first.", false); return; }
        var meta = oeReadMeta();
        oePrintTo(oeBuildKeyHTML(meta, oeGenerated), "Answer Key - " + meta.title + (meta.version ? " - Version " + meta.version : ""));
    }

    // One PCBC answer table: `rows` rows of five question-number +
    // A/B/C/D groups, numbered block-major so column j holds questions
    // j*rows+1 .. (j+1)*rows - the arrangement the board sheet prints.
    //
    // Every table always draws all of its cells. A paper with fewer than
    // sixty questions simply leaves the surplus numbers blank, because
    // OMRLab.scan validates the sheet by counting cells: a short paper
    // that dropped its trailing cells would print a lattice the scanner
    // reports as unsupported-layout instead of reading it.
    function oeOMRTable(count, start, rows) {
        var h = '', j, r, n;
        for (j = 0; j < 5; j++) {
            h += '<div class="omr-col">';
            for (r = 0; r < rows; r++) {
                n = start + j * rows + r + 1;
                h += '<div class="omr-cell"><span class="omr-qn">' +
                     (n <= count ? n : '') + '</span>' +
                     '<span class="omr-b">A</span><span class="omr-b">B</span>' +
                     '<span class="omr-b">C</span><span class="omr-b">D</span></div>';
            }
            h += '</div>';
        }
        return h;
    }

    // Pure: OMR answer sheet in FBISE PCBC SSC-I format. Four black
    // corner squares, a handwritten Roll No. row (five empty boxes — no
    // digit bubbles), the MCQs version box high in the header (candidate
    // shades its bubbles), then two dashed answer tables split by the
    // sequence banner: questions 1-40 in eight rows, 41-60 in four.
    //
    // The geometry IS the contract with OMRLab.scan in omr-check.js:
    // 5x8 + 5x4 groups of four bubbles = the 60 cells it validates, and
    // the banner gap is what splits the two tables. Changing the row
    // counts changes what the scanner reads.
    //
    // Question numbers print at 12px so the scanner's short-side size
    // filter ignores them. Version bubbles are never pre-filled. Header
    // rows keep the board sheet's order: tobe -> version -> time -> roll
    // boxes -> instruction -> banner -> tables.
    function oeBuildOMRHTML(meta, qs) {
        meta = meta || {};
        qs = qs || [];
        var labels = meta.versionLabels;
        if (!labels || !labels.length) labels = ["A"];
        var h = '<div class="paper omr-sheet">';
        h += '<div class="omr-corner omr-tl"></div>';
        h += '<div class="omr-corner omr-tr"></div>';
        h += '<div class="omr-corner omr-bl"></div>';
        h += '<div class="omr-corner omr-br"></div>';
        h += '<div class="omr-school">IMSG I-14/3 ISLAMABAD</div>';
        h += '<div class="omr-title">' + oeEsc(meta.title || "Section A") + '</div>';
        h += '<div class="omr-tobe">To be filled-in by the Candidate</div>';
        h += '<div class="omr-legend">';
        h += '<div class="omr-llabel">CORRECTLY FILLED</div>';
        h += '<div class="omr-lbox"><span class="omr-b omr-fill omr-sm">A</span></div>';
        h += '<div class="omr-llabel">WRONG METHOD</div>';
        h += '<div class="omr-lrow">' +
             '<span class="omr-lbox"><span class="omr-wm">&#10003;</span></span>' +
             '<span class="omr-lbox"><span class="omr-wm">&#10007;</span></span>' +
             '<span class="omr-lbox"><span class="omr-wm">&#9673;</span></span>' +
             '<span class="omr-lbox"><span class="omr-wm">&#9680;</span></span>' +
             '</div>';
        h += '</div>';
        h += '<div class="omr-verrow"><span class="omr-verlabel">MCQs PAPER VERSION</span><span class="omr-vbubs">';
        for (var v = 0; v < labels.length; v++) {
            h += '<span class="omr-b">' + oeEsc(labels[v]) + '</span>';
        }
        h += '</span></div>';
        h += '<div class="omr-timerow"><span>Time Allowed: <u>' + oeEsc(meta.time || "") + ' Minutes</u></span>' +
             '<span>Total Marks: ' + oeEsc(meta.marks === undefined ? "" : meta.marks) + '</span></div>';
        h += '<div class="omr-rollrow"><span class="omr-rolllabel">Roll No.</span><span class="omr-rollboxes">' +
             '<span class="omr-rbox"></span><span class="omr-rbox"></span><span class="omr-rbox"></span>' +
             '<span class="omr-rbox"></span><span class="omr-rbox"></span>' +
             '</span></div>';
        h += '<div class="omr-instr">FILL ONLY ONE BUBBLE FOR EACH CORRECT ANSWER. USE BLACK BALL POINT/MARKER</div>';
        h += '<div class="omr-banner">FOLLOW THE CORRECT SEQUENCE TO FILL-IN THE BUBLES</div>';
        h += '<div class="omr-grid">' + oeOMRTable(qs.length, 0, 8) + '</div>';
        h += '<div class="omr-banner">FOLLOW THE CORRECT SEQUENCE TO FILL-IN THE BUBLES</div>';
        h += '<div class="omr-grid">' + oeOMRTable(qs.length, 40, 4) + '</div>';
        h += '</div>';
        return h;
    }

    function oePrintOMR() {
        if (oeGenerated.length === 0) { oeStatus("Generate a paper first.", false); return; }
        var meta = oeReadMeta();
        oePrintTo(oeBuildOMRHTML(meta, oeGenerated), "OMR Sheet - " + meta.title + (meta.version ? " - Version " + meta.version : ""));
    }

    /* ---------------- OMR photo scanning (Offline Exam) ---------------- */

    // Rolls are auto-assigned in UPLOAD ORDER from the class label, e.g.
    // class "9B" -> 9B-01, 9B-02, ... Students handwrite the same ID in
    // the OMR roll boxes (five boxes fit "9B-01" exactly). Order is the
    // contract: if a sheet was uploaded out of order, fix its Roll No.
    // field before saving. cls is optional so tests can pass it directly.
    function oeRollPrefix(cls) {
        if (cls === undefined) cls = ($("oeClass") && $("oeClass").value) || "";
        cls = String(cls).trim().replace(/\s+/g, "").replace(/-+$/, "");
        if (!cls || cls === "-") return "";
        return cls + "-";
    }

    // Upload-order numbering: the (idx + 1)th sheet gets the next number,
    // skipping any roll already handed out (a sheet uploaded after a
    // removal can never collide with an existing roll).
    function oeRollForIndex(idx, cls) {
        var prefix = oeRollPrefix(cls);
        var used = {}, i;
        for (i = 0; i < oeScans.length; i++) {
            var r = String(oeScans[i].roll || "");
            if (prefix && r.indexOf(prefix) === 0) r = r.slice(prefix.length);
            var n = parseInt(r, 10);
            if (n >= 1) used[n] = true;
        }
        var next = (idx | 0) + 1;
        while (used[next]) next++;
        return prefix + (next < 10 ? "0" + next : String(next));
    }

    function oeScanReset() {
        oeScans = [];
        var list = $("oeScanList");
        if (list) list.innerHTML = "";
    }

    function oeScanSelected() {
        var input = $("oeScanFiles");
        if (!input || !input.files || !input.files.length) return;
        if (oeGenerated.length === 0 && !oeKeyHasAny()) {
            oeCheckStatus("Paste an answer key or load/generate a paper first.", false);
            input.value = "";
            return;
        }
        var files = [];
        for (var i = 0; i < input.files.length; i++) files.push(input.files[i]);
        input.value = "";
        oeScanQueue(files, 0);
    }

    // Lazy-load pdf.js from CDN the first time a PDF is picked. If it
    // cannot load (offline / CDN down) the batch skips PDFs with a clear
    // message instead of failing the whole upload — photos still work.
    var oePdfState = 0; // 0 idle, 1 loading, 2 ready, 3 failed
    var oePdfCbs = [];
    function oePdfFlush() {
        var ok = oePdfState === 2;
        var cbs = oePdfCbs;
        oePdfCbs = [];
        for (var i = 0; i < cbs.length; i++) cbs[i](ok);
    }
    function oeEnsurePdf(cb) {
        if (typeof pdfjsLib !== "undefined") { cb(true); return; }
        if (oePdfState === 3) { cb(false); return; }
        oePdfCbs.push(cb);
        if (oePdfState === 1) return;
        oePdfState = 1;
        var s = document.createElement("script");
        s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        s.onload = function () {
            if (typeof pdfjsLib !== "undefined") {
                pdfjsLib.GlobalWorkerOptions.workerSrc =
                    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
                oePdfState = 2;
            } else {
                oePdfState = 3;
            }
            oePdfFlush();
        };
        s.onerror = function () { oePdfState = 3; oePdfFlush(); };
        document.head.appendChild(s);
        setTimeout(function () { if (oePdfState === 1) { oePdfState = 3; oePdfFlush(); } }, 15000);
    }

    function oeScanQueue(files, idx) {
        if (idx >= files.length) {
            if (files.length > 0) {
                oeCheckStatus("Scanned " + files.length + " file" + (files.length === 1 ? "" : "s") +
                    ". Rolls are assigned in upload order — verify each sheet, then Save" +
                    (oeScans.length > 1 ? " (or Save all)." : "."), true);
            }
            return;
        }
        var f = files[idx];
        var next = function () { oeScanQueue(files, idx + 1); };
        if (f.type === "application/pdf" || /\.pdf$/i.test(f.name || "")) {
            oeScanPdf(f, next);
            return;
        }
        var reader = new FileReader();
        reader.onload = function (e) {
            oeScanProcess(e.target.result, f.name, next);
        };
        reader.onerror = function () {
            oeCheckStatus("Could not read " + f.name + ".", false);
            next();
        };
        reader.readAsDataURL(f);
    }

    // One PDF = one batch: every page is rendered (in page order, so roll
    // order holds) and fed through the same image scan path.
    function oeScanPdf(file, done) {
        oeEnsurePdf(function (ok) {
            if (!ok) {
                oeCheckStatus("PDF support could not load (offline?). Upload photos (JPG/PNG) of the sheets instead — " +
                    file.name + " skipped.", false);
                if (done) done();
                return;
            }
            var reader = new FileReader();
            reader.onerror = function () {
                oeCheckStatus("Could not read " + file.name + ".", false);
                if (done) done();
            };
            reader.onload = function (e) {
                // pdf.js wants a TypedArray — a raw ArrayBuffer is rejected
                // with "Invalid PDF binary data".
                var data = new Uint8Array(e.target.result);
                pdfjsLib.getDocument({ data: data }).promise.then(function (pdf) {
                    var pageNo = 0;
                    var nextPage = function () {
                        pageNo++;
                        if (pageNo > pdf.numPages) { if (done) done(); return; }
                        pdf.getPage(pageNo).then(function (page) {
                            var base = page.getViewport({ scale: 1 });
                            // Render at ~1600px even when the page is smaller
                            // (A4 is only 595x842pt at scale 1 = 72 DPI, far
                            // too coarse for grid detection). Same rule as
                            // the standalone checker's pdfToSheets.
                            var scale = 1600 / Math.max(base.width, base.height);
                            var vp = page.getViewport({ scale: scale });
                            var cv = document.createElement("canvas");
                            cv.width = Math.max(1, Math.round(vp.width));
                            cv.height = Math.max(1, Math.round(vp.height));
                            var ctx = cv.getContext("2d");
                            ctx.fillStyle = "#fff";
                            ctx.fillRect(0, 0, cv.width, cv.height);
                            // "print" intent schedules render chunks with
                            // timers instead of requestAnimationFrame: Chrome
                            // suspends rAF while the tab is hidden, which
                            // would freeze a multi-page scan mid-run.
                            page.render({ canvasContext: ctx, viewport: vp, intent: "print" }).promise.then(function () {
                                oeScanProcess(cv.toDataURL("image/jpeg", 0.9), file.name + " p." + pageNo, nextPage);
                            }, function (err) {
                                if (typeof console !== "undefined") console.error("oeScanPdf render:", err);
                                oeCheckStatus("Could not render page " + pageNo + " of " + file.name + ".", false);
                                nextPage();
                            });
                        }, function (err) {
                            if (typeof console !== "undefined") console.error("oeScanPdf page:", err);
                            nextPage();
                        });
                    };
                    nextPage();
                }, function (err) {
                    if (typeof console !== "undefined") console.error("oeScanPdf open:", err);
                    oeCheckStatus("Could not open PDF " + file.name + " — try exporting it as photos instead.", false);
                    if (done) done();
                });
            };
            reader.readAsArrayBuffer(file);
        });
    }

    // How many questions the uploaded sheets carry: the open paper's
    // count when one is loaded, otherwise the highest question the pasted
    // key covers (sheets printed earlier still scan after a reload).
    function oeScanQCount() {
        if (oeGenerated.length > 0) return oeGenerated.length;
        var n = 0;
        for (var i = 0; i < oeKey.length; i++) if (oeKey[i]) n = i + 1;
        return n > 0 ? n : 60;
    }

    function oeScanProcess(dataURL, fileName, done) {
        var im = new Image();
        im.onload = function () {
            try {
                var maxSide = 1600;
                var scale = Math.min(1, maxSide / Math.max(im.width, im.height));
                var w = Math.max(1, Math.round(im.width * scale));
                var h = Math.max(1, Math.round(im.height * scale));
                var cv = document.createElement("canvas");
                cv.width = w;
                cv.height = h;
                var ctx = cv.getContext("2d");
                ctx.drawImage(im, 0, 0, w, h);
                var img = ctx.getImageData(0, 0, w, h);
                var qCount = oeScanQCount();
                // One scanner for both sheet families: the board's PCBC
                // SSC-I photos and the sheets this app prints. It validates
                // the layout itself, so an unreadable page comes back with
                // ok:false and a warning the cards below already display.
                var res = OMRLab.scan(img, {});
                var answers = [];
                var i;
                for (i = 0; i < qCount; i++) {
                    answers.push(res && res.answers && res.answers[i] !== undefined ? res.answers[i] : null);
                }
                // More than one bubble shaded on a question = multi-marked:
                // graded zero even when the strongest bubble matches the
                // key. The scanner already flags these while it measures
                // each cell; a manual edit clears it.
                var multis = [];
                for (i = 0; i < qCount; i++) {
                    multis.push(!!(res && res.multis && res.multis[i]));
                }
                // The scanner reads answers only. The version is the one
                // printed for this batch and the handwritten roll boxes are
                // assigned in upload order - both fall back exactly as
                // before, should a scanner ever report them.
                var vLabel = (res && res.version) ? res.version
                    : (oeVersionsArr[oeVersionIdx] ? oeVersionsArr[oeVersionIdx].label : "A");
                oeScans.push({
                    key: "scan" + (++oeScanSeq),
                    fileName: fileName,
                    dataURL: dataURL,
                    res: res,
                    // Handwritten roll boxes are never scanner-read; assign
                    // in upload order (9B-01, 9B-02, ...) — teacher can fix.
                    roll: (res && res.rollString) ? res.rollString : oeRollForIndex(oeScans.length),
                    versionLabel: vLabel,
                    answers: answers,
                    multis: multis,
                    saved: false,
                    attemptId: ""
                });
                oeScanRender();
            } catch (e) {
                if (typeof console !== "undefined") console.error("oeScanProcess:", e);
                oeCheckStatus("Could not scan " + fileName + ".", false);
            }
            if (done) done();
        };
        im.onerror = function () {
            oeCheckStatus("Could not load image " + fileName + ".", false);
            if (done) done();
        };
        im.src = dataURL;
    }

    function oeScanByKey(key) {
        for (var i = 0; i < oeScans.length; i++) {
            if (oeScans[i].key === key) return oeScans[i];
        }
        return null;
    }

    // Remove one scanned sheet (cover page, unusable photo). Rolls are
    // fixed at upload time and NOT renumbered, so a saved student's roll
    // can never silently shift to another sheet.
    function oeScanRemove(key) {
        for (var i = 0; i < oeScans.length; i++) {
            if (oeScans[i].key === key) { oeScans.splice(i, 1); break; }
        }
        oeScanRender();
    }

    function oeScanClear() {
        oeScanReset();
        oeScanRender();
        oeCheckStatus("Cleared the scanned sheets from this screen. Results already saved are not affected.", true);
    }

    function oeScanQuestionsFor(scan) {
        for (var i = 0; i < oeVersionsArr.length; i++) {
            if (oeVersionsArr[i].label === scan.versionLabel) return oeVersionsArr[i].questions;
        }
        return oeGenerated;
    }

    // A sheet the scanner could not map onto the answer grid (the
    // grid-not-found warning) is never graded: its empty answers must not
    // drag averages, CSV totals or per-question accuracy down. This is
    // the in-app equivalent of the standalone checker's
    // unsupported-layout rule.
    function oeScanUnreadable(scan) {
        var res = scan && scan.res;
        if (!res) return true;
        if (res.ok === false) return true;
        var w = res.warnings || [];
        return w.indexOf("grid-not-found") >= 0 || w.indexOf("no-input") >= 0;
    }

    // The key a sheet is graded against: an explicitly pasted/imported
    // key wins; otherwise the key is derived from the loaded paper's
    // version questions, so the generate -> print -> scan flow still
    // needs no key entry at all.
    function oeKeyFor(scan) {
        if (oeKeyHasAny()) return oeKey;
        var qs = oeScanQuestionsFor(scan) || [];
        var key = [], i;
        for (i = 0; i < qs.length; i++) key.push(ExamEngine.normAnswerLetter(qs[i]));
        return key;
    }

    // Grade one sheet. The result carries the ExamEngine.gradeDetected
    // shape (score/total/percentage/questions) so save-to-results keeps
    // working, plus the standalone checker's marks view (marks per MCQ).
    // Partial keys grade only the keyed questions (nokey is excluded from
    // every count); a multi-marked question scores zero. Rules live in
    // OMRLab.gradeSheet - this only adapts them to the app's data.
    function oeScanGrade(scan) {
        var notGraded = {
            graded: false, score: 0, total: 0, percentage: 0,
            correct: 0, wrong: 0, blank: 0, keyed: 0,
            marks: 0, marksTotal: 0, percent: 0, perQ: [], questions: []
        };
        if (oeScanUnreadable(scan)) return notGraded;
        var key = oeKeyFor(scan);
        var hasKey = false, k;
        for (k = 0; k < key.length; k++) if (key[k]) { hasKey = true; break; }
        if (!hasKey) return notGraded;
        var g = OMRLab.gradeSheet(key, scan.answers, oeMarksPerQ, scan.multis);
        var qs = oeScanQuestionsFor(scan) || [];
        var out = [], i;
        for (i = 0; i < g.perQ.length; i++) {
            var st = g.perQ[i].status;
            if (st === "nokey") continue;
            var q = qs[i] || {};
            out.push({
                questionId: q.id || ("Q" + (i + 1)),
                selectedAnswer: g.perQ[i].given,
                correctAnswer: g.perQ[i].expected,
                correct: st === "correct",
                topic: q.topic || "General",
                difficulty: ExamEngine.normDifficulty(q.difficulty) || "medium",
                bloom: q.bloom || "knowledge"
            });
        }
        return {
            graded: true,
            score: g.correct, total: g.keyed, percentage: g.percent,
            correct: g.correct, wrong: g.wrong, blank: g.blank, keyed: g.keyed,
            marks: g.marks, marksTotal: g.total, percent: g.percent,
            perQ: g.perQ, questions: out
        };
    }

    function oeScanRoll(key, value) {
        var scan = oeScanByKey(key);
        if (!scan) return;
        scan.roll = value;
        scan.saved = false;
    }

    function oeScanVersion(key, value) {
        var scan = oeScanByKey(key);
        if (!scan) return;
        scan.versionLabel = value;
        scan.saved = false;
        oeScanRender();
    }

    function oeScanAns(key, qi, letter) {
        var scan = oeScanByKey(key);
        if (!scan) return;
        scan.answers[qi] = scan.answers[qi] === letter ? null : letter;
        // A hand-corrected answer is no longer a scanner multi-mark.
        if (scan.multis) scan.multis[qi] = false;
        scan.saved = false;
        oeScanRender();
    }

    function oeSlug(s) {
        return String(s === null || s === undefined ? "" : s)
            .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
    }

    // Grade one scan and persist it as an attempt. Shared by the
    // per-sheet Save button and Save all.
    function oeScanPersist(scan) {
        var roll = String(scan.roll || "").replace(/^\s+|\s+$/g, "");
        if (!roll) return { ok: false, msg: "Enter the student Roll No. first." };
        var grade = oeScanGrade(scan);
        if (!grade.graded) {
            return { ok: false, msg: "This sheet has no grade yet — paste an answer key (or load a paper) and make sure the layout was read." };
        }
        var qs = oeScanQuestionsFor(scan);
        var meta = oeReadMeta();
        var attempt = oeBuildOfflineAttempt(scan, qs, grade, meta, roll);
        var ok = false;
        if (typeof saveAttempt === "function") ok = saveAttempt(attempt);
        scan.roll = roll;
        scan.saved = ok;
        scan.attemptId = ok ? attempt.attemptId : "";
        return ok
            ? { ok: true, grade: grade, msg: "Saved result for " + roll + " — " + grade.score + "/" + grade.total +
                (grade.percentage !== undefined ? " (" + grade.percentage + "%)" : "") + "." }
            : { ok: false, grade: grade, msg: "Could not save result for " + roll + " — kept on this screen." };
    }

    function oeScanSave(key) {
        var scan = oeScanByKey(key);
        if (!scan) return;
        var r = oeScanPersist(scan);
        oeScanRender();
        oeCheckStatus(r.msg, r.ok);
    }

    // Batch save: every not-yet-saved sheet (rolls are auto-assigned, so
    // all of them have one). Failures are counted and reported, never
    // silent — the failed sheets stay on screen for another try.
    function oeSaveAll() {
        var saved = 0, failed = 0, skipped = 0, i;
        for (i = 0; i < oeScans.length; i++) {
            if (oeScans[i].saved) { skipped++; continue; }
            var r = oeScanPersist(oeScans[i]);
            if (r.ok) saved++; else failed++;
        }
        oeScanRender();
        if (failed === 0) {
            oeCheckStatus("Saved " + saved + " result" + (saved === 1 ? "" : "s") +
                (skipped ? " (" + skipped + " already saved)" : "") + ".", true);
        } else {
            oeCheckStatus("Saved " + saved + ", failed " + failed + " — check each sheet's Roll No., then try again.", false);
        }
    }

    // The paper's class field is free text ("9B", "CLASS-9B", "9 B"...).
    // Resolve it to a real class id so offline results join that class's
    // analytics; an unmatched label stays empty rather than guessing a
    // class the sheet never belonged to.
    function oeResolveClassId(label) {
        var raw = String(label === undefined || label === null ? "" : label);
        var norm = raw.toLowerCase().replace(/[\s_-]+/g, "");
        if (!norm) return "";
        var list = (typeof classes !== "undefined" && classes) ? classes : [];
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c) continue;
            var cid = String(c.id || "").toLowerCase().replace(/[\s_-]+/g, "");
            var cname = String(c.name || "").toLowerCase().replace(/[\s_-]+/g, "");
            var cgs = (String(c.grade === undefined || c.grade === null ? "" : c.grade) +
                String(c.section || "")).toLowerCase().replace(/[\s_-]+/g, "");
            if (norm === cid || norm === cname || (cgs && norm === cgs)) return c.id;
        }
        return "";
    }

    function oeBuildOfflineAttempt(scan, qs, grade, meta, roll) {
        var now = new Date().toISOString();
        var subject = qs[0] && qs[0].subject ? qs[0].subject : "General";
        var gradeLevel = qs[0] && qs[0].grade ? qs[0].grade : 9;
        var title = meta.title || "Offline Exam";
        var attemptId = "offline-" + oeSlug(roll) + "-" + oeSlug(title) +
            (scan.versionLabel ? "-" + oeSlug(scan.versionLabel) : "");
        var attempt = {
            attemptId: attemptId,
            timestamp: now,
            startedAt: now,
            completedAt: now,
            studentId: roll,
            classId: oeResolveClassId(meta.className),
            // Results belong to the teacher whose session saved them —
            // same rule as the saved paper itself (fix 1).
            ownerId: (Auth.getUser() && Auth.getUser().id) || "",
            subject: subject,
            grade: gradeLevel,
            score: grade.score,
            total: grade.total,
            percentage: grade.percentage,
            timeSpent: 0,
            mode: "offlineExam",
            title: title + (scan.versionLabel ? " (Version " + scan.versionLabel + ")" : ""),
            source: "photo",
            questions: grade.questions,
            topicPerformance: {}
        };
        var t;
        for (var i = 0; i < grade.questions.length; i++) {
            var gq = grade.questions[i];
            var topic = gq.topic || "General";
            if (!attempt.topicPerformance[topic]) {
                attempt.topicPerformance[topic] = { correct: 0, total: 0 };
            }
            attempt.topicPerformance[topic].total++;
            if (gq.correct) attempt.topicPerformance[topic].correct++;
        }
        for (t in attempt.topicPerformance) {
            var tp = attempt.topicPerformance[t];
            tp.percentage = tp.total > 0
                ? Number(((tp.correct / tp.total) * 100).toFixed(2)) : 0;
        }
        return attempt;
    }

    function oeScanRender() {
        var list = $("oeScanList");
        if (!list) return;
        var h = "";
        for (var s = 0; s < oeScans.length; s++) h += oeScanCardHTML(oeScans[s]);
        list.innerHTML = h;
        oeScanSummaryRender();
        oeQStatsRender();
    }

    // Batch marks table: one row per scanned sheet — the "gives marks of
    // each student" view. Recomputed live from the per-sheet grades.
    // Unreadable sheets stay visible but ungraded, and are excluded from
    // the average (same rule as the standalone checker).
    function oeScanSummaryRender() {
        var box = $("oeScanSummary");
        if (!box) return;
        if (!oeScans.length) { box.innerHTML = ""; return; }
        var unsaved = 0, gradedCount = 0, sumPct = 0;
        var h = '<div class="oe-summary"><h5>Marks summary</h5>';
        h += '<div class="oe-summary-scroll"><table class="oe-summary-table">' +
             '<thead><tr><th>#</th><th>Sheet</th><th>Roll No.</th><th>Ver.</th>' +
             '<th>Correct</th><th>Wrong</th><th>Blank</th><th>Marks</th><th>%</th>' +
             '<th>Status</th></tr></thead><tbody>';
        for (var i = 0; i < oeScans.length; i++) {
            var sc = oeScans[i];
            var grade = oeScanGrade(sc);
            if (!sc.saved) unsaved++;
            if (grade.graded) { gradedCount++; sumPct += grade.percent; }
            h += "<tr>";
            h += "<td>" + (i + 1) + "</td>";
            h += "<td>" + oeEsc(sc.fileName) + "</td>";
            h += "<td>" + oeEsc(sc.roll || "—") + "</td>";
            h += "<td>" + oeEsc(sc.versionLabel || "?") + "</td>";
            if (grade.graded) {
                h += "<td>" + grade.correct + "/" + grade.keyed + "</td>";
                h += "<td>" + grade.wrong + "</td>";
                h += "<td>" + grade.blank + "</td>";
                h += "<td>" + grade.marks + "/" + grade.marksTotal + "</td>";
                h += "<td>" + grade.percent + "</td>";
            } else {
                h += "<td>&mdash;</td><td>&mdash;</td><td>&mdash;</td><td>&mdash;</td><td>&mdash;</td>";
            }
            h += "<td>" + (sc.saved
                ? '<span class="oe-badge ok">saved</span>'
                : (grade.graded
                    ? '<span class="oe-badge">pending</span>'
                    : '<span class="oe-badge warn">not graded</span>')) + "</td>";
            h += "</tr>";
        }
        var avg = gradedCount ? Math.round((sumPct / gradedCount) * 100) / 100 : 0;
        var avgLabel = gradedCount === oeScans.length
            ? "Average" : "Average (" + gradedCount + " graded)";
        h += "</tbody><tfoot><tr><th colspan=\"8\">" + avgLabel + "</th><th>" +
             avg + "%</th><th></th></tr></tfoot></table></div>";
        if (unsaved > 0) {
            h += '<div class="oe-summary-foot"><button type="button" class="action-btn" onclick="oeSaveAll()">' +
                 "&#128190; Save all (" + unsaved + " pending)</button>" +
                 '<span class="oe-hint">Rolls follow upload order &mdash; fix any sheet out of order before saving.</span></div>';
        }
        h += "</div>";
        box.innerHTML = h;
    }

    function oeScanCardHTML(scan) {
        var grade = oeScanGrade(scan);
        var unreadable = oeScanUnreadable(scan);
        var labels = [];
        var i, L;
        for (i = 0; i < oeVersionsArr.length; i++) labels.push(oeVersionsArr[i].label);
        if (labels.length === 0) labels = ["A"];
        var res = scan.res || {};
        var warn = res.warnings && res.warnings.length ? res.warnings.join(", ") : "";
        var h = '<div class="oe-scan' + (scan.saved ? " saved" : "") + '">';
        h += '<div class="oe-scan-photo"><img src="' + scan.dataURL +
             '" alt="" title="Click to enlarge" onclick="oeZoomOpen(this.src)">' +
             '<span class="oe-zoomhint">Click to enlarge</span></div>';
        h += '<div class="oe-scan-side">';
        h += '<div class="oe-scan-head"><strong>' + oeEsc(scan.fileName) + '</strong>';
        h += ' <button type="button" class="icon-btn" onclick="oeScanRemove(\'' + scan.key +
             '\')" title="Remove this sheet">&times;</button>';
        if (unreadable) h += ' <span class="oe-badge warn">not graded</span>';
        if (res.confidence === "low") h += ' <span class="oe-badge warn">low confidence</span>';
        if (warn) h += ' <span class="oe-scan-warn">' + oeEsc(warn) + '</span>';
        if (scan.saved) h += ' <span class="oe-badge ok">saved</span>';
        h += '</div>';
        h += '<div class="oe-scan-meta">';
        h += '<label>Roll No. <input type="text" class="oe-scan-roll" value="' + oeEsc(scan.roll) +
             '" oninput="oeScanRoll(\'' + scan.key + '\', this.value)"></label>';
        h += '<label>Version <select onchange="oeScanVersion(\'' + scan.key + '\', this.value)">';
        for (i = 0; i < labels.length; i++) {
            h += '<option value="' + labels[i] + '"' +
                 (labels[i] === scan.versionLabel ? " selected" : "") + '>' + labels[i] + '</option>';
        }
        h += '</select></label>';
        h += '</div>';
        if (unreadable) {
            h += '<div class="oe-scan-note">This page could not be read as an OMR sheet ' +
                 '(unsupported layout). It is left out of the average, the CSV totals and ' +
                 'the per-question accuracy &mdash; grade it by hand.</div>';
        } else {
            h += '<div class="oe-scan-grid">';
            for (i = 0; i < scan.answers.length; i++) {
                var expected = grade.perQ[i] ? grade.perQ[i].expected : "";
                var multi = !!(scan.multis && scan.multis[i]);
                h += '<div class="oe-aq"><span class="oe-aqn">' + (i + 1) + '</span>';
                for (L = 0; L < 4; L++) {
                    var let_ = "ABCD".charAt(L);
                    var on = scan.answers[i] === let_;
                    var cls = "oe-ab" + (on ? " on" : "");
                    if (on && let_ === expected) cls += " good";
                    else if (on && expected) cls += " bad";
                    else if (!on && let_ === expected) cls += " hint";
                    if (multi) cls += " multi";
                    h += '<button type="button" class="' + cls + '"' +
                         (multi ? ' title="More than one bubble marked: zero marks"' : '') +
                         ' onclick="oeScanAns(\'' + scan.key + '\',' + i + ',\'' + let_ + '\')">' +
                         let_ + '</button>';
                }
                h += '</div>';
            }
            h += '</div>';
            if (grade.graded) {
                h += '<div class="oe-scan-foot"><strong>Score: ' + grade.correct + '/' + grade.keyed +
                     '</strong> &middot; ' + grade.percent + '% &middot; ' +
                     grade.marks + '/' + grade.marksTotal + ' marks';
                h += '<button type="button" class="action-btn" onclick="oeScanSave(\'' + scan.key + '\')">' +
                     (scan.saved ? "Save again" : "Save result") + '</button>';
                h += '</div>';
            } else {
                h += '<div class="oe-scan-foot"><span class="oe-scan-note">No answer key yet ' +
                     '&mdash; paste a key or load a paper to grade this sheet.</span></div>';
            }
        }
        h += '</div></div>';
        return h;
    }

    /* ---------------- OMR Check tab: key, stats, CSV, zoom --------------- */

    function oeCheckStatus(msg, ok) { ebSetStatus(msg, ok, "oeCheck"); }

    function oeKeyStatusSet(msg, ok) {
        var el = $("oeKeyStatus");
        if (!el) return;
        el.textContent = msg;
        el.className = "oe-keystatus " + (ok ? "ok" : "bad");
    }

    function oeKeyHasAny() {
        for (var i = 0; i < oeKey.length; i++) if (oeKey[i]) return true;
        return false;
    }

    // A loaded/generated paper is authoritative: drop any pasted key so a
    // stale external key can never grade the paper's own sheets silently.
    function oeClearPastedKey() {
        oeKey = [];
        oeKeyText = "";
        var ta = $("oeKeyText");
        if (ta) ta.value = "";
        oeKeyChipsRender();
    }

    function oeKeyChipsRender() {
        var el = $("oeKeyChips");
        if (!el) return;
        if (!oeKeyHasAny()) {
            el.innerHTML = '<span class="oe-hint">No key applied yet.</span>';
            return;
        }
        var h = [], q;
        for (q = 0; q < OMRLab.QCOUNT; q++) {
            h.push('<span class="oe-kchip' + (oeKey[q] ? "" : " empty") +
                '" title="Q' + (q + 1) + '">' + (oeKey[q] || "-") + '</span>');
        }
        el.innerHTML = h.join("");
    }

    // Shared apply path: the paste box, the key PDF and the saved paper
    // all land here so parsing/reporting stay in one place.
    function oeApplyKeyText(text, source) {
        var parsed = OMRLab.parseKey(text);
        if (parsed.count === 0) {
            oeKeyStatusSet("No answers found in " + source + ".", false);
            return false;
        }
        oeKey = parsed.key;
        oeKeyText = text;
        var ta = $("oeKeyText");
        if (ta) ta.value = text;
        var msg = "Key applied: " + parsed.count + "/" + OMRLab.QCOUNT + " from " + source;
        if (parsed.missing.length) {
            msg += " (missing: " + parsed.missing.slice(0, 8).join(", ") +
                (parsed.missing.length > 8 ? ", ..." : "") + ")";
        }
        oeKeyStatusSet(msg, parsed.count === OMRLab.QCOUNT);
        oeKeyChipsRender();
        oeScanRender();
        return true;
    }

    function oeApplyKey() {
        var ta = $("oeKeyText");
        return oeApplyKeyText(ta ? ta.value : "", "the key box");
    }

    function oeKeyPdfPick() {
        var input = $("oeKeyPdfFile");
        if (input) input.click();
    }

    // Text layer of every page of a key PDF -> the shared apply path.
    // Reuses the tab's own lazy pdf.js loader, so photos keep working
    // when the CDN is unreachable.
    function oeKeyFromPdf(file, cb) {
        oeEnsurePdf(function (ok) {
            if (!ok) { cb(new Error("PDF support could not load (offline?).")); return; }
            var reader = new FileReader();
            reader.onerror = function () { cb(new Error("Could not read " + file.name + ".")); };
            reader.onload = function (e) {
                var data = new Uint8Array(e.target.result);
                pdfjsLib.getDocument({ data: data }).promise.then(function (pdf) {
                    var texts = [], pageNo = 0;
                    var nextPage = function () {
                        pageNo++;
                        if (pageNo > pdf.numPages) { cb(null, texts.join(" ")); return; }
                        pdf.getPage(pageNo).then(function (page) {
                            page.getTextContent().then(function (tc) {
                                for (var i = 0; i < tc.items.length; i++) {
                                    if (tc.items[i].str) texts.push(tc.items[i].str);
                                }
                                nextPage();
                            }, function (err) { cb(err); });
                        }, function (err) { cb(err); });
                    };
                    nextPage();
                }, function (err) { cb(err); });
            };
            reader.readAsArrayBuffer(file);
        });
    }

    function oeKeyPdfSelected() {
        var input = $("oeKeyPdfFile");
        var f = input && input.files && input.files[0];
        if (input) input.value = "";
        if (!f) return;
        oeKeyStatusSet("Reading key PDF...", true);
        oeKeyFromPdf(f, function (err, text) {
            if (err) { oeKeyStatusSet(String(err.message || err), false); return; }
            if (OMRLab.parseKey(text).count === 0) {
                oeKeyStatusSet("No key text found in " + f.name +
                    " (scanned image PDF?). Paste the key instead.", false);
                return;
            }
            oeApplyKeyText(text, f.name);
        });
    }

    // Key of the newest saved paper. Only the key lands here - the paper
    // itself stays in the Offline Exam tab and scanned sheets are never
    // touched, so loading a key can't wipe work in progress.
    function oeKeyFromSaved() {
        var best = null, i;
        for (i = 0; i < (typeof exams !== "undefined" ? exams.length : 0); i++) {
            var e = exams[i];
            if (!e || !e.versions || !e.versions.length) continue;
            if (!oeExamVisible(e)) continue;
            if (!best || String(e.createdAt || "") > String(best.createdAt || "")) best = e;
        }
        if (!best) {
            oeKeyStatusSet("No saved paper found - generate and save a paper first.", false);
            return;
        }
        var qs = best.versions[0].questions || [];
        var parts = [], n = 0, j;
        for (j = 0; j < qs.length; j++) {
            var letter = ExamEngine.normAnswerLetter(qs[j]);
            if (letter) n++;
            parts.push((j + 1) + ". " + (letter || "-"));
            if ((j + 1) % 6 === 0) parts.push("\n");
        }
        if (n === 0) {
            oeKeyStatusSet('Saved paper "' + (best.title || "Untitled") + '" has no answer key.', false);
            return;
        }
        var text = parts.join(" ").replace(/\s+\n/g, "\n").replace(/\s+$/, "");
        oeApplyKeyText(text, 'saved paper "' + (best.title || "Untitled") + '" (' + n + ")");
    }

    function oeMarksChanged() {
        var input = $("oeMarksPerQ");
        var v = input ? parseFloat(input.value) : NaN;
        if (!isFinite(v) || v <= 0) v = 0.5;
        oeMarksPerQ = v;
        if (input) input.value = v;
        oeScanRender();
    }

    // Per-question accuracy across graded sheets: correct % of the sheets
    // that answered the question, one chip per question the sheets carry.
    function oeQStatsRender() {
        var box = $("oeQStats");
        if (!box) return;
        if (!oeScans.length) {
            box.innerHTML = '<span class="oe-hint">No sheets yet.</span>';
            return;
        }
        var graded = [], n = 0, i;
        for (i = 0; i < oeScans.length; i++) {
            var g = oeScanGrade(oeScans[i]);
            if (g.graded) graded.push({ grade: g });
            if (oeScans[i].answers.length > n) n = oeScans[i].answers.length;
        }
        if (!graded.length) {
            box.innerHTML = '<span class="oe-hint">No graded sheets yet - apply an answer key.</span>';
            return;
        }
        var stats = OMRLab.questionStats(graded);
        var cells = [];
        for (i = 0; i < n && i < stats.length; i++) {
            var st = stats[i];
            var band = st.accuracy >= 80 ? " good" : (st.accuracy >= 50 ? " mid" : " low");
            cells.push('<span class="oe-qs' + band + '" title="Q' + st.q + ": " +
                st.correct + " right, " + st.wrong + " wrong, " + st.blank +
                ' blank">' + st.q + " " + st.accuracy + "%</span>");
        }
        box.innerHTML = cells.join("");
    }

    /* ------------------------------ csv --------------------------------- */

    function oeCsvEsc(v) {
        v = String(v === undefined || v === null ? "" : v);
        if (v.indexOf("\"") >= 0 || v.indexOf(",") >= 0 ||
            v.indexOf("\n") >= 0 || v.indexOf("\r") >= 0) {
            return "\"" + v.replace(/"/g, "\"\"") + "\"";
        }
        return v;
    }

    // One UTF-8 BOM CSV: a summary block, then a per-question block.
    // Unreadable sheets keep roll/file/warnings but empty numeric cells
    // (never a fake 0) and are excluded from the per-question stats.
    function oeBuildCsv() {
        var lines = [], i, q;
        lines.push("roll,file,correct,wrong,blank,marks,total,percent,warnings");
        var graded = [];
        for (i = 0; i < oeScans.length; i++) {
            var s = oeScans[i];
            var g = oeScanGrade(s);
            var warn = (s.res && s.res.warnings ? s.res.warnings : []).slice();
            if (!g.graded) {
                if (oeScanUnreadable(s)) warn.unshift("not-graded");
                lines.push([oeCsvEsc(s.roll), oeCsvEsc(s.fileName),
                            "", "", "", "", "", "",
                            oeCsvEsc(warn.join(";"))].join(","));
                continue;
            }
            graded.push({ grade: g });
            lines.push([oeCsvEsc(s.roll), oeCsvEsc(s.fileName), g.correct, g.wrong,
                        g.blank, g.marks, g.marksTotal, g.percent,
                        oeCsvEsc(warn.join(";"))].join(","));
        }
        lines.push("");
        lines.push("question,correct,wrong,blank,accuracy%");
        var stats = OMRLab.questionStats(graded);
        var n = 0;
        for (i = 0; i < oeScans.length; i++) {
            if (oeScans[i].answers.length > n) n = oeScans[i].answers.length;
        }
        for (q = 0; q < stats.length && q < n; q++) {
            lines.push([stats[q].q, stats[q].correct, stats[q].wrong, stats[q].blank,
                        stats[q].accuracy].join(","));
        }
        return "\uFEFF" + lines.join("\r\n");
    }

    function oeExportCsv() {
        if (!oeScans.length) {
            oeCheckStatus("No sheets to export yet.", false);
            return;
        }
        var text = oeBuildCsv();
        var blob = new Blob([text], { type: "text/csv;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        var d = new Date();
        var pad = function (n) { return n < 10 ? "0" + n : String(n); };
        a.href = url;
        a.download = "omr-check-" + d.getFullYear() + "-" + pad(d.getMonth() + 1) +
            "-" + pad(d.getDate()) + ".csv";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        oeCheckStatus("CSV downloaded (summary + per-question).", true);
    }

    // Clear All: every sheet on this screen. Results already saved are
    // never affected (same contract as the standalone checker).
    function oeClearAll() {
        if (!oeScans.length) {
            oeCheckStatus("No sheets to clear.", false);
            return;
        }
        if (!confirm("Remove all " + oeScans.length + " sheet results from this page?")) return;
        oeScanReset();
        oeScanRender();
        oeCheckStatus("All sheets cleared. Results already saved are not affected.", true);
    }

    /* ----------------------------- zoom --------------------------------- */

    // Full-page view of a sheet photo so a doubtful card can be checked
    // against the original without leaving the tab.
    function oeZoomOpen(src) {
        var z = $("oeZoom"), im = $("oeZoomImg");
        if (!z || !im || !src) return;
        im.src = src;
        z.hidden = false;
    }

    function oeZoomClose() {
        var z = $("oeZoom");
        if (z) z.hidden = true;
    }

    /* ----------------------------- init --------------------------------- */

    function oeCheckInit() {
        if (!oeCheckBound) {
            oeCheckBound = true;
            document.addEventListener("keydown", function (ev) {
                if (ev && ev.keyCode === 27) oeZoomClose();
            });
        }
        var mk = $("oeMarksPerQ");
        if (mk) mk.value = oeMarksPerQ;
        oeKeyChipsRender();
        var cnt = 0, i;
        for (i = 0; i < oeKey.length; i++) if (oeKey[i]) cnt++;
        if (cnt > 0) {
            oeKeyStatusSet("Key applied: " + cnt + "/" + OMRLab.QCOUNT + ".", cnt === OMRLab.QCOUNT);
        } else {
            var ta = $("oeKeyText");
            if (ta && ta.value.replace(/\s+/g, "") !== "") {
                oeKeyStatusSet("Key text not applied yet - click Apply Key.", false);
            } else {
                oeKeyStatusSet("Paste the answer key (1. C 2. C ... or CDCD...).", true);
            }
        }
        oeScanRender();
        if (!oeScans.length) {
            oeCheckStatus("Paste the answer key, then upload photos or a PDF of the filled sheets.", true);
        }
    }


    function renderClassAnalyticsContent(cid) {
        var c = $("classAnalyticsContent");
        if (!c) return;
        c.innerHTML = '<div class="chart-section"><p style="text-align:center;color:var(--text-mid);padding:20px;">Loading class analytics...</p></div>';
        var data = TeacherAnalytics.getClassOverview(analyticsFilters(cid));
        var classStudents = [];
        for (var i = 0; i < studentAccounts.length; i++) {
            if (studentAccounts[i].classId === cid) classStudents.push(studentAccounts[i]);
        }
        var h = '';

        // Class-specific overview
        var overview = TeacherAnalytics.getTeacherOverview(analyticsFilters(cid, { teacherClasses: [cid] }));
        h += '<div class="chart-section" style="margin-bottom:20px;">';
        h += '<h4 style="margin-bottom:16px;font-size:16px;">&#128200; Class Overview</h4>';
        h += '<div class="overview-cards">';
        h += '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + overview.totalStudents + '</div><div class="card-label">Total Students</div></div>';
        h += '<div class="overview-card average"><div class="card-icon">&#9889;</div><div class="card-value">' + overview.activeStudents + '</div><div class="card-label">Active (30d)</div></div>';
        var partColor = overview.participationRate >= 70 ? 'var(--success)' : overview.participationRate >= 50 ? 'var(--accent)' : 'var(--error)';
        h += '<div class="overview-card quizzes"><div class="card-icon">&#128202;</div><div class="card-value" style="color:' + partColor + ';">' + overview.participationRate + '%</div><div class="card-label">Participation</div></div>';
        h += '<div class="overview-card questions"><div class="card-icon">&#128221;</div><div class="card-value">' + overview.totalAttempts + '</div><div class="card-label">Assessments Attempted</div></div>';
        h += '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + overview.averagePercentage + '%</div><div class="card-label">Average Score</div></div>';
        var accColor = overview.accuracy >= 70 ? 'var(--success)' : overview.accuracy >= 50 ? 'var(--accent)' : 'var(--error)';
        h += '<div class="overview-card average"><div class="card-icon">&#127919;</div><div class="card-value" style="color:' + accColor + ';">' + overview.accuracy + '%</div><div class="card-label">Accuracy</div></div>';
        h += '</div>';
        var trendIcon = overview.trendDirection === "improving" ? "&#128200;" : overview.trendDirection === "declining" ? "&#128201;" : "&#128203;";
        var trendColor = overview.trendDirection === "improving" ? "var(--success)" : overview.trendDirection === "declining" ? "var(--error)" : "var(--text-mid)";
        var trendLabel = overview.trendDirection === "improving" ? "Improving" : overview.trendDirection === "declining" ? "Declining" : "Stable";
        h += '<div style="margin-top:16px;padding:12px 16px;background:var(--bg-main);border-radius:8px;display:flex;align-items:center;gap:8px;">';
        h += '<span style="font-size:20px;">' + trendIcon + '</span>';
        h += '<div>';
        h += '<div style="font-weight:600;color:' + trendColor + ';">Performance Trend: ' + trendLabel + '</div>';
        h += '<div style="font-size:12px;color:var(--text-mid);">' + overview.completionRate + '% completion rate &bull; ' + overview.trendDataPoints + ' data points</div>';
        h += '</div></div>';
        h += '</div>';

        if (data.totalAttempts === 0) {
            c.innerHTML = h + '</div><div class="chart-section"><p style="color:var(--text-mid);text-align:center;padding:20px;">No quiz attempts for this class yet.</p></div>';
            return;
        }
        var ca = getAttemptsForTeacher(analyticsFilters(cid));
        var modeCounts = {};
        for (var i = 0; i < ca.length; i++) {
            var m = ca[i].mode || "practice";
            if (!modeCounts[m]) modeCounts[m] = 0;
            modeCounts[m]++;
        }
        h += '<div class="overview-cards">';
        h += '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + data.totalAttempts + '</div><div class="card-label">Total Attempts</div></div>';
        h += '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + data.averagePercentage + '%</div><div class="card-label">Average</div></div>';
        h += '<div class="overview-card average"><div class="card-icon">&#127919;</div><div class="card-value">' + data.accuracy + '%</div><div class="card-label">Accuracy</div></div>';
        h += '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + data.uniqueStudents + '</div><div class="card-label">Students</div></div>';
        h += '</div>';
        h += '<div class="chart-section"><h4>&#128202; Attempt Types</h4><div style="display:flex;gap:12px;flex-wrap:wrap;">';
        for (var m in modeCounts) {
            var label = MODE_LABELS[m] || m;
            h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 16px;border-radius:8px;font-size:13px;"><strong>' + modeCounts[m] + '</strong> ' + label + '</div>';
        }
        h += '</div></div>';
        var dist = TeacherAnalytics.getClassPerformanceDistribution(analyticsFilters(cid));
        h += renderClassPerformanceDistribution(dist);
        h += renderClassAverageContext(data, dist);
        try { h += renderAdvancedClassAnalytics(cid); } catch(e) {}
        for (var m in modeCounts) {
            h += renderModeBarGraph(ca, m, MODE_LABELS[m] || m, MODE_COLORS[m] || "#6366f1");
        }
        h += renderClassAssessmentTrend(ca);
        h += renderClassAssessmentComparison(cid);
        h += renderClassTopicMastery(cid);
        h += renderClassDifficultQuestions(cid);
        h += renderTeacherDeepAnalytics(ca);
        c.innerHTML = h;

        // Class-specific Teacher Insights
        renderClassTeacherInsights(c, cid);

        var recs = TeacherAnalytics.getRecommendations(analyticsFilters(cid));
        renderRecommendationsPanel(c, recs, "Recommendations for This Class");

        var actionableInsights = TeacherAnalytics.getActionableInsights(analyticsFilters(cid, { teacherClasses: [cid] }));
        renderActionableInsightsPanel(c, actionableInsights, "Actionable Insights");
    }

    function renderClassTeacherInsights(container, cid) {
        if (!container) return;
        var insights = TeacherAnalytics.getTeacherInsights(analyticsFilters(cid, { teacherClasses: [cid] }));
        if (!insights || insights.length === 0) {
            var noInsightsDiv = document.createElement("div");
            noInsightsDiv.className = "insight-panel";
            noInsightsDiv.innerHTML = '<div class="chart-section" style="margin-top:20px;"><h4>&#128161; Teacher Insights</h4><div class="insight-card insight-ok"><span class="insight-icon">&#10003;</span><div class="insight-body"><div class="insight-message">No immediate concerns identified.</div><div class="insight-detail">No sufficient assessment data for insights.</div></div></div></div>';
            container.appendChild(noInsightsDiv);
            return;
        }
        var h = '<div class="chart-section" style="margin-top:20px;"><h4>&#128161; Teacher Insights</h4><div class="insight-list">';
        var categoryIcons = {
            needs_support: "&#9888;",
            weak_topic: "&#9888;",
            declining: "&#128201;",
            strong_topic: "&#10003;",
            improving: "&#128200;"
        };
        var categoryColors = {
            needs_support: "var(--error)",
            weak_topic: "var(--warning, #f59e0b)",
            declining: "var(--error)",
            strong_topic: "var(--success)",
            improving: "var(--success)"
        };
        for (var i = 0; i < insights.length; i++) {
            var ins = insights[i];
            var icon = categoryIcons[ins.category] || "&#8505;";
            var color = categoryColors[ins.category] || "var(--text-mid)";
            var cardClass = "insight-card";
            if (ins.category === "needs_support" || ins.category === "weak_topic" || ins.category === "declining") cardClass += " insight-warn";
            else cardClass += " insight-ok";
            h += '<div class="' + cardClass + '">';
            h += '<span class="insight-icon" style="color:' + color + ';">' + icon + '</span>';
            h += '<div class="insight-body">';
            var msg = ins.message;
            if (ins.data && ins.data.affectedStudentIds) {
                for (var si = 0; si < ins.data.affectedStudentIds.length; si++) {
                    var sid = ins.data.affectedStudentIds[si];
                    var sname = getStudentName(sid);
                    if (sname !== sid) {
                        msg = msg.replace(sid, sname);
                    }
                }
            }
            h += '<div class="insight-message">' + msg + '</div>';
            if (ins.actionLabel) {
                var entityData = ins.data ? JSON.stringify(ins.data).replace(/"/g, '&quot;') : '';
                h += '<div class="insight-action"><button class="insight-link" onclick="insightNavigate(\'' + ins.actionTarget + '\', ' + (entityData || 'null') + ')">' + ins.actionLabel + ' &rarr;</button></div>';
            }
            h += '</div></div>';
        }
        h += '</div></div>';
        var insightDiv = document.createElement("div");
        insightDiv.className = "insight-panel";
        insightDiv.innerHTML = h;
        container.appendChild(insightDiv);
    }

    function renderStudentPerformanceUI(container, data, advanced, studentName, cid, backBtn) {
        if (!container) return;
        if (!data) {
            container.innerHTML = (backBtn || '') + '<div class="chart-section"><h4>&#128100; ' + (studentName || 'Student') + '</h4><p style="color:var(--text-mid);font-size:0.9rem;">No data available for this student.</p></div>';
            return;
        }
        if (data.totalAttempts === 0) {
            container.innerHTML = (backBtn || '') + '<div class="chart-section"><h4>&#128100; ' + studentName + '</h4><p style="color:var(--text-mid);font-size:0.9rem;">No assessment data available for this student yet.</p></div>';
            return;
        }
        var avg = data.averagePercentage;
        var perfLevel = "Developing";
        var perfColor = "var(--accent)";
        if (avg >= 80) { perfLevel = "Strong"; perfColor = "var(--success)"; }
        else if (avg < 50) { perfLevel = "Needs Support"; perfColor = "var(--error)"; }
        var h = (backBtn || '') + '<div class="chart-section"><h4>&#128100; ' + studentName + '</h4>';
        h += '<div class="overview-cards" style="margin-bottom:16px;">';
        h += '<div class="overview-card average" style="border-left-color:' + perfColor + ';"><div class="card-icon">&#128200;</div><div class="card-value" style="color:' + perfColor + ';">' + data.averagePercentage + '%</div><div class="card-label">Average Score</div></div>';
        h += '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + data.totalAttempts + '</div><div class="card-label">Attempts</div></div>';
        h += '<div class="overview-card students" style="border-left-color:' + perfColor + ';"><div class="card-icon">&#127942;</div><div class="card-value" style="color:' + perfColor + ';">' + perfLevel + '</div><div class="card-label">Performance Level</div></div>';
        h += '<div class="overview-card average"><div class="card-icon">&#127919;</div><div class="card-value">' + data.bestPercentage + '%</div><div class="card-label">Best Score</div></div>';
        h += '</div>';
        h += renderStudentTrend(data);
        var strengths = data.topicStrengths || [];
        var weaknesses = data.topicWeaknesses || [];
        if (strengths.length > 0) {
            h += '<div class="chart-section"><h4>&#127942; Strengths</h4>';
            h += '<div class="bar-graph">';
            for (var i = 0; i < strengths.length; i++) {
                var t = strengths[i];
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label" title="' + t.topic + '">' + t.topic + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + t.accuracy + '%;background:#10b981;"><span class="bar-graph-value">' + t.accuracy + '%</span></div></div>';
                h += '</div>';
            }
            h += '</div></div>';
        }
        if (weaknesses.length > 0) {
            h += '<div class="chart-section"><h4>&#128683; Needs Support</h4>';
            h += '<div class="bar-graph">';
            for (var i = 0; i < weaknesses.length; i++) {
                var t = weaknesses[i];
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label" title="' + t.topic + '">' + t.topic + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + t.accuracy + '%;background:#ef4444;"><span class="bar-graph-value">' + t.accuracy + '%</span></div></div>';
                h += '</div>';
            }
            h += '</div></div>';
        }
        h += renderStudentRecentAttempts(data);
        if (advanced) { h += renderAdvancedStudentAnalytics(advanced); }
        h += '</div>';
        container.innerHTML = h;
    }

    function renderStudentTrend(data) {
        var recent = data ? data.recentPerformance : null;
        if (!recent || !Array.isArray(recent) || recent.length < 2) {
            return '<div class="chart-section"><h4>&#128200; Trend</h4><p style="color:var(--text-mid);font-size:0.9rem;">Not enough data to determine a trend. At least 2 attempts are needed.</p></div>';
        }
        var sorted = recent.slice().sort(function(a, b) {
            if (!a.timestamp || !b.timestamp) return 0;
            return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
        });
        var trendDirection = "stable";
        if (sorted.length >= 3) {
            var half = Math.floor(sorted.length / 2);
            var recentSum = 0, olderSum = 0;
            for (var i = half; i < sorted.length; i++) recentSum += sorted[i].percentage;
            for (var i = 0; i < half; i++) olderSum += sorted[i].percentage;
            var recentAvg = (sorted.length - half) > 0 ? recentSum / (sorted.length - half) : 0;
            var olderAvg = half > 0 ? olderSum / half : 0;
            var diff = recentAvg - olderAvg;
            if (diff > 3) trendDirection = "improving";
            else if (diff < -3) trendDirection = "declining";
        } else if (sorted.length === 2) {
            var diff = sorted[1].percentage - sorted[0].percentage;
            if (diff > 5) trendDirection = "improving";
            else if (diff < -5) trendDirection = "declining";
        }
        var trendIcon = trendDirection === "improving" ? "&#128200;" : trendDirection === "declining" ? "&#128201;" : "&#128203;";
        var trendColor = trendDirection === "improving" ? "var(--success)" : trendDirection === "declining" ? "var(--error)" : "var(--text-mid)";
        var trendLabel = trendDirection === "improving" ? "Improving" : trendDirection === "declining" ? "Declining" : "Stable";
        var h = '<div class="chart-section"><h4>&#128200; Trend</h4>';
        h += '<div style="display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--bg-main);border-radius:8px;margin-bottom:16px;">';
        h += '<span style="font-size:24px;">' + trendIcon + '</span>';
        h += '<div><div style="font-weight:600;color:' + trendColor + ';">' + trendLabel + '</div>';
        h += '<div style="font-size:12px;color:var(--text-mid);">Based on ' + sorted.length + ' attempts</div></div></div>';
        h += '<div class="bar-graph">';
        var showCount = Math.min(sorted.length, 10);
        var startIdx = Math.max(0, sorted.length - showCount);
        for (var i = startIdx; i < sorted.length; i++) {
            var td = sorted[i];
            var pct = td.percentage;
            var color = pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';
            var label = td.timestamp ? String(td.timestamp).substring(0, 10) : ('Attempt ' + (i + 1));
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label" title="' + label + '">' + label + '</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + pct + '%;background:' + color + ';"><span class="bar-graph-value">' + pct + '%</span></div></div>';
            h += '</div>';
        }
        h += '</div></div>';
        return h;
    }

    function renderStudentRecentAttempts(data) {
        var recent = data ? data.recentPerformance : null;
        if (!recent || !Array.isArray(recent) || recent.length === 0) return '';
        var sorted = recent.slice().sort(function(a, b) {
            if (!a.timestamp || !b.timestamp) return 0;
            return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
        });
        var showCount = Math.min(sorted.length, 10);
        var h = '<div class="chart-section"><h4>&#128197; Recent Attempts</h4>';
        h += '<table class="history-table"><thead><tr><th>Date</th><th>Type</th><th>Score</th><th>Percentage</th></tr></thead><tbody>';
        for (var i = 0; i < showCount; i++) {
            var a = sorted[i];
            var dateStr = a.timestamp ? String(a.timestamp).substring(0, 10) : 'Unknown';
            var pctColor = a.percentage >= 70 ? 'var(--success)' : a.percentage >= 50 ? 'var(--accent)' : 'var(--error)';
            var modeLabel = getAttemptTypeLabel(a);
            var modeColor = MODE_COLORS[a.mode] || "#6366f1";
            h += '<tr>';
            h += '<td>' + dateStr + '</td>';
            h += '<td><span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:0.75rem;font-weight:600;background:' + modeColor + '22;color:' + modeColor + ';">' + modeLabel + '</span></td>';
            h += '<td>' + a.score + '/' + a.total + '</td>';
            h += '<td style="color:' + pctColor + ';font-weight:700;">' + a.percentage + '%</td>';
            h += '</tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderAdvancedStudentAnalytics(advanced) {
        if (!advanced || typeof advanced !== 'object') return '';
        var h = '';

        // Learning Consistency
        if (advanced.consistency) {
            var c = advanced.consistency;
            var cColor = c.level === 'consistent' ? 'var(--success)' : c.level === 'moderate' ? 'var(--accent)' : 'var(--error)';
            var cIcon = c.level === 'consistent' ? '&#9989;' : c.level === 'moderate' ? '&#9888;' : '&#10060;';
            h += '<div class="chart-section"><h4>&#128200; Learning Consistency</h4>';
            h += '<div style="padding:12px 16px;background:var(--bg-main);border-radius:8px;margin-bottom:12px;">';
            h += '<div style="display:flex;align-items:center;gap:12px;">';
            h += '<span style="font-size:20px;">' + cIcon + '</span>';
            h += '<div><div style="font-weight:600;color:' + cColor + ';text-transform:capitalize;">' + c.level + '</div>';
            h += '<div style="font-size:12px;color:var(--text-mid);">Std Dev: ' + c.stdDev + '% | CV: ' + c.cv + '%</div>';
            h += '</div></div></div></div>';
        }

        // Difficulty Performance
        if (advanced.difficultyPerformance && advanced.difficultyPerformance.length > 0) {
            h += '<div class="chart-section"><h4>&#127919; Difficulty Performance</h4>';
            h += '<div class="bar-graph">';
            for (var i = 0; i < advanced.difficultyPerformance.length; i++) {
                var dp = advanced.difficultyPerformance[i];
                var dpColor = dp.accuracy >= 70 ? '#10b981' : dp.accuracy >= 50 ? '#f59e0b' : '#ef4444';
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label" style="text-transform:capitalize;">' + dp.difficulty + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + dp.accuracy + '%;background:' + dpColor + ';"><span class="bar-graph-value">' + dp.accuracy + '% (' + dp.correct + '/' + dp.total + ')</span></div></div>';
                h += '</div>';
            }
            h += '</div></div>';
        }

        // Bloom Performance
        if (advanced.bloomPerformance && advanced.bloomPerformance.length > 0) {
            h += '<div class="chart-section"><h4>&#129504; Bloom Performance</h4>';
            h += '<div class="bar-graph">';
            for (var i = 0; i < advanced.bloomPerformance.length; i++) {
                var bp = advanced.bloomPerformance[i];
                var bpColor = bp.accuracy >= 70 ? '#10b981' : bp.accuracy >= 50 ? '#f59e0b' : '#ef4444';
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label" style="text-transform:capitalize;">' + bp.bloom + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + bp.accuracy + '%;background:' + bpColor + ';"><span class="bar-graph-value">' + bp.accuracy + '% (' + bp.correct + '/' + bp.total + ')</span></div></div>';
                h += '</div>';
            }
            h += '</div></div>';
        }

        // Time-Accuracy Behavior
        if (advanced.timeAccuracy && advanced.timeAccuracy.sufficientData) {
            var ta = advanced.timeAccuracy;
            h += '<div class="chart-section"><h4>&#9201; Time-Accuracy Behavior</h4>';
            h += '<div class="overview-cards" style="margin-bottom:12px;">';
            h += '<div class="overview-card average" style="border-left-color:#10b981;"><div class="card-icon">&#9889;</div><div class="card-value" style="font-size:1rem;color:#10b981;">' + ta.fastAccurate + '%</div><div class="card-label">Fast + Accurate</div></div>';
            h += '<div class="overview-card average" style="border-left-color:#3b82f6;"><div class="card-icon">&#128214;</div><div class="card-value" style="font-size:1rem;color:#3b82f6;">' + ta.slowAccurate + '%</div><div class="card-label">Slow + Accurate</div></div>';
            h += '<div class="overview-card average" style="border-left-color:#f59e0b;"><div class="card-icon">&#9888;</div><div class="card-value" style="font-size:1rem;color:#f59e0b;">' + ta.fastInaccurate + '%</div><div class="card-label">Fast + Inaccurate</div></div>';
            h += '<div class="overview-card average" style="border-left-color:#ef4444;"><div class="card-icon">&#128683;</div><div class="card-value" style="font-size:1rem;color:#ef4444;">' + ta.slowInaccurate + '%</div><div class="card-label">Slow + Inaccurate</div></div>';
            h += '</div>';
            h += '<div style="font-size:12px;color:var(--text-mid);">Avg time per question: ' + ta.avgTimePerQuestion + 's</div>';
            h += '</div>';
        } else if (advanced.timeAccuracy && !advanced.timeAccuracy.sufficientData) {
            h += '<div class="chart-section"><h4>&#9201; Time-Accuracy Behavior</h4>';
            h += '<p style="color:var(--text-mid);font-size:0.9rem;">Insufficient time data to display behavior analysis.</p>';
            h += '</div>';
        }

        // Practice vs Assessment Comparison
        if (advanced.modeComparison) {
            var mc = advanced.modeComparison;
            var mcColor = mc.pattern === 'balanced' ? 'var(--success)' : mc.pattern === 'better_in_practice' ? 'var(--accent)' : 'var(--error)';
            var mcLabel = mc.pattern === 'balanced' ? 'Balanced' : mc.pattern === 'better_in_practice' ? 'Better in Practice' : 'Better in Assessment';
            h += '<div class="chart-section"><h4>&#128202; Practice vs Assessment</h4>';
            h += '<div class="overview-cards" style="margin-bottom:12px;">';
            h += '<div class="overview-card average" style="border-left-color:var(--accent);"><div class="card-icon">&#128221;</div><div class="card-value" style="font-size:1rem;">' + mc.practiceAvg + '%</div><div class="card-label">Practice Avg (' + mc.practiceAttempts + ' attempts)</div></div>';
            h += '<div class="overview-card average" style="border-left-color:var(--error);"><div class="card-icon">&#128203;</div><div class="card-value" style="font-size:1rem;">' + mc.assessmentAvg + '%</div><div class="card-label">Assessment Avg (' + mc.assessmentAttempts + ' attempts)</div></div>';
            h += '</div>';
            h += '<div style="padding:8px 12px;background:var(--bg-main);border-radius:6px;font-size:0.85rem;"><span style="font-weight:600;color:' + mcColor + ';">' + mcLabel + '</span>';
            h += ' <span style="color:var(--text-mid);">(Practice: ' + mc.practiceAccuracy + '% accuracy | Assessment: ' + mc.assessmentAccuracy + '% accuracy)</span></div>';
            h += '</div>';
        }

        // Risk Trajectory
        if (advanced.riskTrajectory) {
            var rt = advanced.riskTrajectory;
            var rtColor = rt.trajectory === 'improving' ? 'var(--success)' : rt.trajectory === 'worsening' ? 'var(--error)' : 'var(--text-mid)';
            var rtIcon = rt.trajectory === 'improving' ? '&#128200;' : rt.trajectory === 'worsening' ? '&#128201;' : '&#128203;';
            var rtLabel = rt.trajectory === 'improving' ? 'Improving' : rt.trajectory === 'worsening' ? 'Worsening' : 'Stable';
            h += '<div class="chart-section"><h4>&#127919; Risk Trajectory</h4>';
            h += '<div style="padding:12px 16px;background:var(--bg-main);border-radius:8px;">';
            h += '<div style="display:flex;align-items:center;gap:12px;margin-bottom:8px;">';
            h += '<span style="font-size:24px;">' + rtIcon + '</span>';
            h += '<div><div style="font-weight:600;color:' + rtColor + ';">' + rtLabel + '</div>';
            h += '<div style="font-size:12px;color:var(--text-mid);">Recent avg: ' + rt.recentAvg + '% | Overall avg: ' + rt.overallAvg + '% | Diff: ' + rt.difference + '%</div>';
            h += '</div></div>';
            h += '<div style="font-size:12px;color:var(--text-mid);">Based on ' + rt.recentCount + ' recent vs ' + rt.totalAttempts + ' total attempts</div>';
            h += '</div></div>';
        }

        // Confidence indicator
        if (advanced.confidence) {
            var confColor = advanced.confidence === 'high' ? 'var(--success)' : advanced.confidence === 'medium' ? 'var(--accent)' : 'var(--text-mid)';
            h += '<div class="chart-section" style="padding:8px 16px;background:var(--bg-main);border-radius:8px;">';
            h += '<div style="font-size:12px;color:' + confColor + ';font-weight:600;">Data Confidence: ' + advanced.confidence.charAt(0).toUpperCase() + advanced.confidence.slice(1) + ' (' + advanced.totalAttempts + ' attempts)</div>';
            h += '</div>';
        }

        return h;
    }

    function renderClassPerformanceDistribution(dist) {
        if (!dist || dist.totalAttempts === 0) return '';
        var h = '<div class="chart-section"><h4>&#128202; Performance Distribution</h4>';
        h += '<div class="overview-cards" style="margin-bottom:16px;">';
        h += '<div class="overview-card students" style="border-left-color:#10b981;"><div class="card-icon">&#127942;</div><div class="card-value" style="color:#10b981;">' + dist.strong + '</div><div class="card-label">Strong (80%+)</div></div>';
        h += '<div class="overview-card average" style="border-left-color:#f59e0b;"><div class="card-icon">&#128218;</div><div class="card-value" style="color:#f59e0b;">' + dist.developing + '</div><div class="card-label">Developing (50-79%)</div></div>';
        h += '<div class="overview-card quizzes" style="border-left-color:#ef4444;"><div class="card-icon">&#128683;</div><div class="card-value" style="color:#ef4444;">' + dist.needsSupport + '</div><div class="card-label">Needs Support (&lt;50%)</div></div>';
        h += '</div>';
        h += '<div class="bar-graph">';
        h += '<div class="bar-graph-row">';
        h += '<div class="bar-graph-label">Strong</div>';
        h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + dist.strongPct + '%;background:#10b981;"><span class="bar-graph-value">' + dist.strongPct + '%</span></div></div>';
        h += '</div>';
        h += '<div class="bar-graph-row">';
        h += '<div class="bar-graph-label">Developing</div>';
        h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + dist.developingPct + '%;background:#f59e0b;"><span class="bar-graph-value">' + dist.developingPct + '%</span></div></div>';
        h += '</div>';
        h += '<div class="bar-graph-row">';
        h += '<div class="bar-graph-label">Needs Support</div>';
        h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + dist.needsSupportPct + '%;background:#ef4444;"><span class="bar-graph-value">' + dist.needsSupportPct + '%</span></div></div>';
        h += '</div></div></div>';
        return h;
    }

    function renderClassAverageContext(data, dist) {
        if (!data || data.totalAttempts === 0) return '';
        var avg = data.averagePercentage;
        var contextText = '';
        if (dist && dist.totalAttempts > 0) {
            if (dist.dominantLevel === "Strong") contextText = 'Most students are performing at the Strong level.';
            else if (dist.dominantLevel === "Needs Support") contextText = 'Most students need additional support.';
            else contextText = 'Most students are performing at the Developing level.';
        }
        var avgColor = avg >= 70 ? 'var(--success)' : avg >= 50 ? 'var(--accent)' : 'var(--error)';
        var h = '<div class="chart-section"><h4>&#128200; Class Average Context</h4>';
        h += '<div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">';
        h += '<div style="text-align:center;min-width:100px;">';
        h += '<div style="font-size:2.5rem;font-weight:700;color:' + avgColor + ';">' + avg + '%</div>';
        h += '<div style="font-size:0.85rem;color:var(--text-mid);">Class Average</div>';
        h += '</div>';
        h += '<div style="flex:1;min-width:200px;">';
        if (contextText) h += '<p style="margin:0 0 8px;color:var(--text-dark);font-size:0.95rem;">' + contextText + '</p>';
        h += '<p style="margin:0;font-size:0.8rem;color:var(--text-mid);">Based on ' + data.totalAttempts + ' assessment attempts from ' + data.uniqueStudents + ' students</p>';
        h += '</div></div></div>';
        return h;
    }

    function renderAdvancedClassAnalytics(cid) {
        var advanced = TeacherAnalytics.getAdvancedClassAnalytics(analyticsFilters(cid));
        if (!advanced || advanced.totalAttempts === 0) return '';
        var h = '';

        // Performance Spread
        if (advanced.performanceSpread) {
            var ps = advanced.performanceSpread;
            var psColor = ps.level === 'consistent' ? 'var(--success)' : ps.level === 'moderate' ? 'var(--accent)' : 'var(--error)';
            var psIcon = ps.level === 'consistent' ? '&#9989;' : ps.level === 'moderate' ? '&#9888;' : '&#10060;';
            var psLabel = ps.level === 'consistent' ? 'Consistent' : ps.level === 'moderate' ? 'Moderate Spread' : 'Highly Variable';
            h += '<div class="chart-section"><h4>&#128200; Performance Spread</h4>';
            h += '<div style="padding:12px 16px;background:var(--bg-main);border-radius:8px;margin-bottom:12px;">';
            h += '<div style="display:flex;align-items:center;gap:12px;">';
            h += '<span style="font-size:20px;">' + psIcon + '</span>';
            h += '<div><div style="font-weight:600;color:' + psColor + ';">' + psLabel + '</div>';
            h += '<div style="font-size:12px;color:var(--text-mid);">Range: ' + ps.min + '% – ' + ps.max + '% | Std Dev: ' + ps.stdDev + '% | CV: ' + ps.cv + '%</div>';
            h += '</div></div></div></div>';
        }

        // Student Group Breakdown
        if (advanced.studentGroups) {
            var sg = advanced.studentGroups;
            h += '<div class="chart-section"><h4>&#128101; Student Groups</h4>';
            h += '<div class="bar-graph">';
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label">Strong (&#8805;80%)</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + sg.strongPct + '%;background:#10b981;"><span class="bar-graph-value">' + sg.strong + ' (' + sg.strongPct + '%)</span></div></div>';
            h += '</div>';
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label">Developing (50-79%)</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + sg.developingPct + '%;background:#f59e0b;"><span class="bar-graph-value">' + sg.developing + ' (' + sg.developingPct + '%)</span></div></div>';
            h += '</div>';
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label">Needs Support (&lt;50%)</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + sg.needsSupportPct + '%;background:#ef4444;"><span class="bar-graph-value">' + sg.needsSupport + ' (' + sg.needsSupportPct + '%)</span></div></div>';
            h += '</div></div>';
            h += '<div style="font-size:12px;color:var(--text-mid);margin-top:8px;">Based on ' + sg.total + ' unique students</div>';
            h += '</div>';
        }

        // Practice vs Assessment Comparison
        if (advanced.practiceAssessment) {
            var pa = advanced.practiceAssessment;
            var paColor = pa.pattern === 'balanced' ? 'var(--success)' : pa.pattern === 'better_in_practice' ? 'var(--accent)' : 'var(--error)';
            var paLabel = pa.pattern === 'balanced' ? 'Balanced' : pa.pattern === 'better_in_practice' ? 'Better in Practice' : 'Better in Assessment';
            h += '<div class="chart-section"><h4>&#128202; Practice vs Assessment</h4>';
            h += '<div class="overview-cards" style="margin-bottom:12px;">';
            h += '<div class="overview-card average" style="border-left-color:var(--accent);"><div class="card-icon">&#128221;</div><div class="card-value" style="font-size:1rem;">' + pa.practiceAvg + '%</div><div class="card-label">Practice Avg (' + pa.practiceAttempts + ' attempts, ' + pa.practiceStudents + ' students)</div></div>';
            h += '<div class="overview-card average" style="border-left-color:var(--error);"><div class="card-icon">&#128203;</div><div class="card-value" style="font-size:1rem;">' + pa.assessmentAvg + '%</div><div class="card-label">Assessment Avg (' + pa.assessmentAttempts + ' attempts, ' + pa.assessmentStudents + ' students)</div></div>';
            h += '</div>';
            h += '<div style="padding:8px 12px;background:var(--bg-main);border-radius:6px;font-size:0.85rem;"><span style="font-weight:600;color:' + paColor + ';">' + paLabel + '</span>';
            h += ' <span style="color:var(--text-mid);">(Practice: ' + pa.practiceAccuracy + '% accuracy | Assessment: ' + pa.assessmentAccuracy + '% accuracy | Diff: ' + pa.difference + '%)</span></div>';
            h += '</div>';
        }

        // Class Weak Topics
        if (advanced.weakTopics && advanced.weakTopics.length > 0) {
            h += '<div class="chart-section"><h4>&#9888; Class Weak Topics</h4>';
            h += '<p style="font-size:0.8rem;color:var(--text-mid);margin-bottom:12px;">Topics with class accuracy below 60% (3+ questions attempted)</p>';
            h += '<div class="bar-graph">';
            for (var i = 0; i < advanced.weakTopics.length; i++) {
                var wt = advanced.weakTopics[i];
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label" title="' + wt.topic + '">' + wt.topic + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + wt.accuracy + '%;background:#ef4444;"><span class="bar-graph-value">' + wt.accuracy + '% (' + wt.correctAnswers + '/' + wt.totalQuestions + ')</span></div></div>';
                h += '</div>';
            }
            h += '</div></div>';
        } else if (advanced.weakTopics && advanced.weakTopics.length === 0) {
            h += '<div class="chart-section"><h4>&#9888; Class Weak Topics</h4>';
            h += '<p style="color:var(--text-mid);font-size:0.9rem;">No topics below 60% class accuracy. Good performance across all topics.</p>';
            h += '</div>';
        }

        // Data Sufficiency
        if (advanced.dataSufficiency) {
            var ds = advanced.dataSufficiency;
            var dsColor = ds.hasEnoughData ? 'var(--success)' : 'var(--text-mid)';
            h += '<div class="chart-section" style="padding:8px 16px;background:var(--bg-main);border-radius:8px;">';
            h += '<div style="font-size:12px;color:' + dsColor + ';font-weight:600;">Data Confidence: ' + advanced.confidence.charAt(0).toUpperCase() + advanced.confidence.slice(1);
            h += ' | ' + ds.totalAttempts + ' attempts from ' + ds.uniqueStudents + ' students';
            if (ds.totalStudents > 0) h += ' | ' + ds.participationRate + '% participation';
            h += '</div></div>';
        }

        return h;
    }

    function renderClassAssessmentTrend(ca) {
        if (!ca || ca.length < 2) {
            return '<div class="chart-section"><h4>&#128200; Performance Trend</h4><p style="color:var(--text-mid);font-size:0.9rem;">Not enough data to determine a trend. At least 2 attempts are needed.</p></div>';
        }
        var trendData = Analytics.getAssessmentTrend(ca);
        var trendDirection = Analytics.getTrendDirection(ca);
        var trendIcon = trendDirection === "improving" ? "&#128200;" : trendDirection === "declining" ? "&#128201;" : "&#128203;";
        var trendColor = trendDirection === "improving" ? "var(--success)" : trendDirection === "declining" ? "var(--error)" : "var(--text-mid)";
        var trendLabel = trendDirection === "improving" ? "Improving" : trendDirection === "declining" ? "Declining" : "Stable";
        var h = '<div class="chart-section"><h4>&#128200; Performance Trend</h4>';
        h += '<div style="display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--bg-main);border-radius:8px;margin-bottom:16px;">';
        h += '<span style="font-size:24px;">' + trendIcon + '</span>';
        h += '<div><div style="font-weight:600;color:' + trendColor + ';">' + trendLabel + '</div>';
        h += '<div style="font-size:12px;color:var(--text-mid);">Based on ' + trendData.length + ' attempts</div></div></div>';
        h += '<div class="bar-graph">';
        var showCount = Math.min(trendData.length, 15);
        var startIdx = Math.max(0, trendData.length - showCount);
        for (var i = startIdx; i < trendData.length; i++) {
            var td = trendData[i];
            var pct = td.percentage;
            var color = pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';
            var label = td.timestamp ? String(td.timestamp).substring(0, 10) : ('Attempt ' + (i + 1));
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label" title="' + label + '">' + label + '</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + pct + '%;background:' + color + ';"><span class="bar-graph-value">' + pct + '%</span></div></div>';
            h += '</div>';
        }
        h += '</div></div>';
        return h;
    }

    function renderClassAssessmentComparison(cid) {
        var comparison = TeacherAnalytics.getAssessmentComparison(analyticsFilters(cid));
        if (!comparison || comparison.length === 0) return '';
        var h = '<div class="chart-section"><h4>&#128202; Assessment Comparison</h4>';
        h += '<table class="history-table"><thead><tr><th>Assessment</th><th>Attempts</th><th>Avg Score</th><th>Accuracy</th></tr></thead><tbody>';
        for (var i = 0; i < comparison.length; i++) {
            var c = comparison[i];
            var avgColor = c.averagePercentage >= 70 ? 'var(--success)' : c.averagePercentage >= 50 ? 'var(--accent)' : 'var(--error)';
            h += '<tr>';
            h += '<td style="font-weight:600;">' + c.label + '</td>';
            h += '<td>' + c.attempts + '</td>';
            h += '<td style="color:' + avgColor + ';font-weight:700;">' + c.averagePercentage + '%</td>';
            h += '<td>' + c.accuracy + '%</td>';
            h += '</tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderClassTopicMastery(cid) {
        var topics = TeacherAnalytics.getTopicMastery(analyticsFilters(cid));
        if (!topics || topics.length === 0) {
            return '<div class="chart-section"><h4>&#128218; Topic Mastery</h4><p style="color:var(--text-mid);font-size:0.9rem;">No topic performance data available yet.</p></div>';
        }
        var h = '<div class="chart-section" id="topicMasterySection"><h4>&#128218; Topic Mastery</h4>';
        var needsSupport = [];
        var developing = [];
        var strong = [];
        for (var i = 0; i < topics.length; i++) {
            if (topics[i].masteryLevel === "Needs Support") needsSupport.push(topics[i]);
            else if (topics[i].masteryLevel === "Developing") developing.push(topics[i]);
            else strong.push(topics[i]);
        }
        if (needsSupport.length > 0) {
            h += '<div style="margin-bottom:16px;">';
            h += '<div style="font-size:0.85rem;font-weight:600;color:#ef4444;margin-bottom:8px;">&#128683; Needs Most Attention</div>';
            for (var i = 0; i < needsSupport.length; i++) {
                var t = needsSupport[i];
                h += '<div class="topic-mastery-item" data-topic="' + t.topic + '" style="display:flex;align-items:center;gap:12px;margin-bottom:8px;padding:8px 12px;background:#fef2f2;border-radius:8px;">';
                h += '<div style="flex:1;min-width:0;">';
                h += '<div style="font-weight:600;font-size:0.9rem;color:var(--text-dark);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + t.topic + '">' + t.topic + '</div>';
                h += '<div style="font-size:0.75rem;color:var(--text-mid);">' + t.correctAnswers + '/' + t.totalQuestions + ' correct</div>';
                h += '</div>';
                h += '<div style="text-align:right;min-width:60px;">';
                h += '<div style="font-weight:700;color:#ef4444;font-size:0.95rem;">' + t.accuracy + '%</div>';
                h += '</div>';
                h += '</div>';
                h += '<div class="topic-mastery-bar" data-topic="' + t.topic + '" style="height:4px;background:var(--bg-tertiary,#e2e8f0);border-radius:2px;margin-bottom:12px;">';
                h += '<div style="height:100%;width:' + t.accuracy + '%;background:#ef4444;border-radius:2px;"></div>';
                h += '</div>';
            }
            h += '</div>';
        }
        if (developing.length > 0) {
            h += '<div style="margin-bottom:16px;">';
            h += '<div style="font-size:0.85rem;font-weight:600;color:#f59e0b;margin-bottom:8px;">&#128218; Developing</div>';
            for (var i = 0; i < developing.length; i++) {
                var t = developing[i];
                h += '<div class="topic-mastery-item" data-topic="' + t.topic + '" style="display:flex;align-items:center;gap:12px;margin-bottom:8px;padding:8px 12px;background:#fffbeb;border-radius:8px;">';
                h += '<div style="flex:1;min-width:0;">';
                h += '<div style="font-weight:600;font-size:0.9rem;color:var(--text-dark);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + t.topic + '">' + t.topic + '</div>';
                h += '<div style="font-size:0.75rem;color:var(--text-mid);">' + t.correctAnswers + '/' + t.totalQuestions + ' correct</div>';
                h += '</div>';
                h += '<div style="text-align:right;min-width:60px;">';
                h += '<div style="font-weight:700;color:#f59e0b;font-size:0.95rem;">' + t.accuracy + '%</div>';
                h += '</div>';
                h += '</div>';
                h += '<div class="topic-mastery-bar" data-topic="' + t.topic + '" style="height:4px;background:var(--bg-tertiary,#e2e8f0);border-radius:2px;margin-bottom:12px;">';
                h += '<div style="height:100%;width:' + t.accuracy + '%;background:#f59e0b;border-radius:2px;"></div>';
                h += '</div>';
            }
            h += '</div>';
        }
        if (strong.length > 0) {
            h += '<div>';
            h += '<div style="font-size:0.85rem;font-weight:600;color:#10b981;margin-bottom:8px;">&#127942; Strong</div>';
            for (var i = 0; i < strong.length; i++) {
                var t = strong[i];
                h += '<div class="topic-mastery-item" data-topic="' + t.topic + '" style="display:flex;align-items:center;gap:12px;margin-bottom:8px;padding:8px 12px;background:#ecfdf5;border-radius:8px;">';
                h += '<div style="flex:1;min-width:0;">';
                h += '<div style="font-weight:600;font-size:0.9rem;color:var(--text-dark);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + t.topic + '">' + t.topic + '</div>';
                h += '<div style="font-size:0.75rem;color:var(--text-mid);">' + t.correctAnswers + '/' + t.totalQuestions + ' correct</div>';
                h += '</div>';
                h += '<div style="text-align:right;min-width:60px;">';
                h += '<div style="font-weight:700;color:#10b981;font-size:0.95rem;">' + t.accuracy + '%</div>';
                h += '</div>';
                h += '</div>';
                h += '<div class="topic-mastery-bar" data-topic="' + t.topic + '" style="height:4px;background:var(--bg-tertiary,#e2e8f0);border-radius:2px;margin-bottom:12px;">';
                h += '<div style="height:100%;width:' + t.accuracy + '%;background:#10b981;border-radius:2px;"></div>';
                h += '</div>';
            }
            h += '</div>';
        }
        h += '</div>';
        return h;
    }

    function renderClassDifficultQuestions(cid) {
        var questions = TeacherAnalytics.getQuestionStatistics(analyticsFilters(cid));
        if (!questions || questions.length === 0) {
            return '<div class="chart-section"><h4>&#10067; Difficult Questions</h4><p style="color:var(--text-mid);font-size:0.9rem;">No question data available yet.</p></div>';
        }
        var difficult = [];
        for (var i = 0; i < questions.length; i++) {
            if (questions[i].accuracy < 60 && questions[i].attempts >= 2) {
                difficult.push(questions[i]);
            }
        }
        if (difficult.length === 0) {
            return '<div class="chart-section"><h4>&#10067; Difficult Questions</h4><p style="color:var(--text-mid);font-size:0.9rem;">No questions identified as difficult (all above 60% accuracy or insufficient attempts).</p></div>';
        }
        var h = '<div class="chart-section" id="difficultQuestionsSection"><h4>&#10067; Difficult Questions</h4>';
        h += '<p style="font-size:0.8rem;color:var(--text-mid);margin-bottom:12px;">Questions with less than 60% accuracy and at least 2 responses</p>';
        h += '<table class="history-table"><thead><tr><th>Question</th><th>Topic</th><th>Accuracy</th><th>Responses</th><th>Avg Time</th></tr></thead><tbody>';
        for (var i = 0; i < difficult.length; i++) {
            var q = difficult[i];
            var shortId = q.questionId.length > 20 ? q.questionId.substring(0, 17) + '...' : q.questionId;
            var accColor = q.accuracy < 40 ? '#ef4444' : q.accuracy < 50 ? '#f97316' : '#f59e0b';
            var avgTime = q.averageTimeUsed > 0 ? Math.round(q.averageTimeUsed) + 's' : 'N/A';
            var topicLabel = q.topic || 'General';
            h += '<tr class="question-row" data-question-id="' + q.questionId + '">';
            h += '<td style="font-weight:600;font-size:0.85rem;" title="' + q.questionId + '">' + shortId + '</td>';
            h += '<td style="font-size:0.85rem;">' + topicLabel + '</td>';
            h += '<td style="color:' + accColor + ';font-weight:700;">' + q.accuracy + '%</td>';
            h += '<td>' + q.attempts + '</td>';
            h += '<td>' + avgTime + '</td>';
            h += '</tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function showCTTab(tab) {
        var map = { overview: 0, students: 1, "cross-subject": 2 };
        var ids = ["ctOverviewTab", "ctStudentsTab", "ctCrossSubjectTab"];
        for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) el.style.display = "none"; }
        activateTab("#classTeacherDashboard", map[tab]);
        if (tab === "overview") { $("ctOverviewTab").style.display = "block"; renderCTOverview(); }
        else if (tab === "students") { $("ctStudentsTab").style.display = "block"; renderCTStudents(); }
        else if (tab === "cross-subject") { $("ctCrossSubjectTab").style.display = "block"; renderCTCrossSubject(); }
    }

    function renderCTOverview() {
        var c = $("ctOverviewContent");
        if (!c) return;
        var user = Auth.getUser();
        var ctClassId = user ? user.classId : null;
        var ts = 0;
        var className = "All Classes";
        for (var i = 0; i < studentAccounts.length; i++) {
            if (!ctClassId || studentAccounts[i].classId === ctClassId) ts++;
        }
        if (ctClassId) {
            for (var i = 0; i < classes.length; i++) {
                if (classes[i].id === ctClassId) { className = classes[i].name; break; }
            }
        }
        refreshAttemptsFromFirestore(function() {
            var sa = [];
            for (var i = 0; i < allAttempts.length; i++) {
                if (ctClassId) {
                    var isClass = false;
                    for (var j = 0; j < studentAccounts.length; j++) {
                        if (studentAccounts[j].id === allAttempts[i].studentId && studentAccounts[j].classId === ctClassId) { isClass = true; break; }
                    }
                    if (isClass) sa.push(allAttempts[i]);
                } else {
                    sa.push(allAttempts[i]);
                }
            }
            var avg = sa.length > 0 ? sa.reduce(function(s, a) { return s + a.percentage; }, 0) / sa.length : 0;
            var best = sa.length > 0 ? Math.max.apply(null, sa.map(function(a) { return a.percentage; })) : 0;
            var modeCounts = {};
            for (var i = 0; i < sa.length; i++) {
                var m = sa[i].mode || "practice";
                if (!modeCounts[m]) modeCounts[m] = 0;
                modeCounts[m]++;
            }
            var h = '<div class="overview-cards">' +
                '<div class="overview-card classes"><div class="card-icon">&#127979;</div><div class="card-value">' + className + '</div><div class="card-label">Class</div></div>' +
                '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + ts + '</div><div class="card-label">Students</div></div>' +
                '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + sa.length + '</div><div class="card-label">Attempts</div></div>' +
                '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + avg.toFixed(0) + '%</div><div class="card-label">Average</div></div>' +
                '<div class="overview-card questions"><div class="card-icon">&#127942;</div><div class="card-value">' + best + '%</div><div class="card-label">Best Score</div></div>' +
                '</div>';
            h += '<div class="chart-section"><h4>&#128202; Attempt Types</h4><div style="display:flex;gap:12px;flex-wrap:wrap;">';
            for (var m in modeCounts) {
                h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 16px;border-radius:8px;font-size:13px;"><strong>' + modeCounts[m] + '</strong> ' + (MODE_LABELS[m] || m) + '</div>';
            }
            h += '</div></div>';
            if (sa.length > 0) {
                var diffCount = { excellent: 0, good: 0, needs: 0 };
                for (var i = 0; i < sa.length; i++) {
                    if (sa[i].percentage >= 80) diffCount.excellent++;
                    else if (sa[i].percentage >= 50) diffCount.good++;
                    else diffCount.needs++;
                }
                var total = diffCount.excellent + diffCount.good + diffCount.needs;
                var ePct = total > 0 ? (diffCount.excellent / total * 100) : 0;
                var gPct = total > 0 ? (diffCount.good / total * 100) : 0;
                h += '<div class="chart-section"><h4>&#128202; Results Distribution</h4><div class="donut-container">' +
                    '<div class="donut-chart" style="background: conic-gradient(#10b981 0% ' + ePct + '%, #f59e0b ' + ePct + '% ' + (ePct + gPct) + '%, #ef4444 ' + (ePct + gPct) + '% 100%)">' +
                    '<div class="donut-center"><span class="donut-value">' + total + '</span><span class="donut-label">Total</span></div></div>' +
                    '<div class="donut-legend">' +
                    '<div class="legend-item"><span class="legend-dot" style="background:#10b981"></span>Excellent (80%+): ' + diffCount.excellent + '</div>' +
                    '<div class="legend-item"><span class="legend-dot" style="background:#f59e0b"></span>Good (50-79%): ' + diffCount.good + '</div>' +
                    '<div class="legend-item"><span class="legend-dot" style="background:#ef4444"></span>Needs Work (&lt;50%): ' + diffCount.needs + '</div>' +
                    '</div></div></div>';
            }
            c.innerHTML = h;
        });
    }

    function getStudentStatus(studentId) {
        var lastAttempt = null;
        for (var k = 0; k < allAttempts.length; k++) {
            if (allAttempts[k].studentId === studentId) {
                var ts = allAttempts[k].timestamp ? new Date(allAttempts[k].timestamp).getTime() : 0;
                if (!lastAttempt || ts > lastAttempt) lastAttempt = ts;
            }
        }
        if (!lastAttempt) return { status: "inactive", label: "Inactive", color: "#ef4444" };
        var daysSince = (Date.now() - lastAttempt) / (1000 * 60 * 60 * 24);
        if (daysSince <= 1) return { status: "active", label: "Active", color: "#22c55e" };
        if (daysSince <= 7) return { status: "recent", label: "Recent", color: "#f59e0b" };
        return { status: "inactive", label: "Inactive", color: "#ef4444" };
    }

    function getStudentClassName(classId) {
        for (var j = 0; j < classes.length; j++) {
            if (classes[j].id === classId) return classes[j].name;
        }
        return "N/A";
    }

    function renderStudentTable(containerId, students, options) {
        var c = $(containerId);
        if (!c) return;
        if (typeof closeStudentProgress === "function") closeStudentProgress();
        options = options || {};
        var showClass = options.showClass !== false;
        var showReset = options.showReset || false;
        var filterId = options.filterId || "";
        var user = Auth.getUser();
        var isSubjectTeacher = user && user.role === "teacher";
        var showEditDelete = options.showEditDelete !== false && !isSubjectTeacher;
        var showPassword = options.showPassword !== false && !isSubjectTeacher;

        var h = '';
        h += '<div class="student-filter-bar">';
        h += '<input type="text" id="' + filterId + 'Search" placeholder="Search by name or ID..." oninput="filterStudentTable(\'' + filterId + '\')">';
        if (showClass) {
            h += '<select id="' + filterId + 'ClassFilter" onchange="filterStudentTable(\'' + filterId + '\')">';
            h += '<option value="">All Classes</option>';
            var classMap = {};
            for (var i = 0; i < students.length; i++) {
                if (students[i].classId && !classMap[students[i].classId]) {
                    classMap[students[i].classId] = true;
                    h += '<option value="' + students[i].classId + '">' + getStudentClassName(students[i].classId) + '</option>';
                }
            }
            h += '</select>';
        }
        h += '<select id="' + filterId + 'StatusFilter" onchange="filterStudentTable(\'' + filterId + '\')">';
        h += '<option value="">All Status</option>';
        h += '<option value="active">Active</option>';
        h += '<option value="recent">Recent</option>';
        h += '<option value="inactive">Inactive</option>';
        h += '</select>';
        h += '<select id="' + filterId + 'AttemptsFilter" onchange="filterStudentTable(\'' + filterId + '\')">';
        h += '<option value="">All Attempts</option>';
        h += '<option value="0">No Attempts</option>';
        h += '<option value="1-5">1 - 5</option>';
        h += '<option value="6-10">6 - 10</option>';
        h += '<option value="11-20">11 - 20</option>';
        h += '<option value="20+">20+</option>';
        h += '</select>';
        h += '<select id="' + filterId + 'ModeFilter" onchange="filterStudentTable(\'' + filterId + '\')">';
        h += '<option value="">All Types</option>';
        h += '<option value="practice">Practice</option>';
        h += '<option value="chapter">Chapter Test</option>';
        h += '<option value="assignment">Assignment</option>';
        h += '<option value="random">Random Quiz</option>';
        h += '<option value="quick">Quick Practice</option>';
        h += '<option value="fullbook">Full Book Test</option>';
        h += '<option value="weak">Weak Areas</option>';
        h += '</select>';
        h += '</div>';

        h += '<table id="' + filterId + 'Table"><thead><tr>';
        h += '<th>Name</th>';
        if (showClass) h += '<th>Class</th>';
        h += '<th>Attempts</th><th>Average</th>';
        if (showPassword) h += '<th>Password</th>';
        h += '<th>Actions</th>';
        h += '</tr></thead><tbody>';

        var found = false;
        for (var i = 0; i < students.length; i++) {
            var s = students[i];
            found = true;
            var sa = [];
            var modesUsed = {};
            for (var k = 0; k < allAttempts.length; k++) {
                if (allAttempts[k].studentId === s.id) {
                    sa.push(allAttempts[k]);
                    var m = allAttempts[k].mode || "practice";
                    modesUsed[m] = true;
                }
            }
            var avg = sa.length > 0 ? sa.reduce(function(sum, a) { return sum + a.percentage; }, 0) / sa.length : 0;
            var st = getStudentStatus(s.id);
            var modeKeys = Object.keys(modesUsed).join(",");
            h += '<tr data-class="' + (s.classId || '') + '" data-status="' + st.status + '" data-name="' + (s.name || '').toLowerCase() + '" data-id="' + (s.id || '').toLowerCase() + '" data-attempts="' + sa.length + '" data-modes="' + modeKeys + '">';
            h += '<td>' + s.name + '</td>';
            if (showClass) h += '<td>' + getStudentClassName(s.classId) + '</td>';
            h += '<td>' + sa.length + '</td>';
            h += '<td>' + avg.toFixed(1) + '%</td>';
            if (showPassword) {
                h += '<td>';
                h += '<button onclick="showStudentPassword(\'' + s.id + '\')" class="action-btn secondary" style="font-size:0.8rem;">View</button> ';
                h += '<button onclick="resetStudentPassword(\'' + s.id + '\')" class="action-btn danger" style="font-size:0.8rem;">Reset</button>';
                h += '</td>';
            }
            h += '<td>';
            h += '<button onclick="openStudentPerformanceFromStudents(\'' + s.id + '\', \'' + (s.classId || '') + '\')" class="action-btn">Performance &rarr;</button> ';
            if (showEditDelete) {
                h += '<button onclick="editStudentAccount(\'' + s.id + '\')" class="action-btn">Edit</button> ';
                h += '<button onclick="deleteStudentAccount(\'' + s.id + '\')" class="action-btn danger">Delete</button>';
            }
            h += '</td></tr>';
        }
        if (!found) { c.innerHTML = "<p>No students yet.</p>"; return; }
        h += '</tbody></table>';
        c.innerHTML = h;
    }

    window.openStudentPerformanceFromStudents = function(studentId, classId) {
        var user = Auth.getUser();
        var progressContainer;
        if (user && user.role === "classteacher") {
            progressContainer = $("ctStudentProgressCard");
        } else if (user && user.role === "principal") {
            progressContainer = $("principalStudentProgressCard");
        } else {
            progressContainer = $("studentProgressCard");
        }
        if (!progressContainer) return;
        progressContainer.style.display = "block";
        progressContainer.innerHTML = '<div class="chart-section"><p style="text-align:center;color:var(--text-mid);padding:20px;">Loading student analytics...</p></div>';
        try {
            var studentName = getStudentName(studentId);
            var perf = TeacherAnalytics.getStudentPerformance(studentId, analyticsFilters(classId));
            var advanced = TeacherAnalytics.getAdvancedStudentAnalytics(studentId, analyticsFilters(classId));
            var backBtn = '<div style="margin-bottom:16px;"><button class="action-btn" onclick="closeStudentProgress()">&#8592; Back to Students</button></div>';
            renderStudentPerformanceUI(progressContainer, perf, advanced, studentName, classId, backBtn);
            progressContainer.scrollIntoView({ behavior: "smooth" });
        } catch(e) {
            console.error("[PERF] CRASH:", e.name, e.message, e.stack);
            var backBtn2 = '<div style="margin-bottom:16px;"><button class="action-btn" onclick="closeStudentProgress()">&#8592; Back to Students</button></div>';
            progressContainer.innerHTML = backBtn2 + '<div class="chart-section"><p style="color:var(--error);padding:20px;">Unable to load student analytics. Please try again.</p></div>';
        }
    };

    window.closeStudentProgress = function() {
        var progressCard = $("studentProgressCard");
        var ctProgressCard = $("ctStudentProgressCard");
        var principalProgressCard = $("principalStudentProgressCard");
        if (progressCard) { progressCard.style.display = "none"; progressCard.innerHTML = ""; }
        if (ctProgressCard) { ctProgressCard.style.display = "none"; ctProgressCard.innerHTML = ""; }
        if (principalProgressCard) { principalProgressCard.style.display = "none"; principalProgressCard.innerHTML = ""; }
    };

    window.filterStudentTable = function(filterId) {
        var searchEl = $(filterId + "Search");
        var classEl = $(filterId + "ClassFilter");
        var statusEl = $(filterId + "StatusFilter");
        var attemptsEl = $(filterId + "AttemptsFilter");
        var modeEl = $(filterId + "ModeFilter");
        var table = $(filterId + "Table");
        if (!table) return;
        var search = searchEl ? searchEl.value.toLowerCase() : "";
        var classF = classEl ? classEl.value : "";
        var statusF = statusEl ? statusEl.value : "";
        var attemptsF = attemptsEl ? attemptsEl.value : "";
        var modeF = modeEl ? modeEl.value : "";
        var rows = table.querySelectorAll("tbody tr");
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var name = r.getAttribute("data-name") || "";
            var sid = r.getAttribute("data-id") || "";
            var cls = r.getAttribute("data-class") || "";
            var stat = r.getAttribute("data-status") || "";
            var attemptCount = parseInt(r.getAttribute("data-attempts") || "0", 10);
            var modes = r.getAttribute("data-modes") || "";
            var show = true;
            if (search && name.indexOf(search) === -1 && sid.indexOf(search) === -1) show = false;
            if (classF && cls !== classF) show = false;
            if (statusF && stat !== statusF) show = false;
            if (attemptsF) {
                if (attemptsF === "0" && attemptCount !== 0) show = false;
                else if (attemptsF === "1-5" && (attemptCount < 1 || attemptCount > 5)) show = false;
                else if (attemptsF === "6-10" && (attemptCount < 6 || attemptCount > 10)) show = false;
                else if (attemptsF === "11-20" && (attemptCount < 11 || attemptCount > 20)) show = false;
                else if (attemptsF === "20+" && attemptCount < 21) show = false;
            }
            if (modeF && modes.indexOf(modeF) === -1) show = false;
            r.style.display = show ? "" : "none";
        }
    };

    function renderCTStudents() {
        var user = Auth.getUser();
        var ctClassId = user ? user.classId : null;
        var filtered = [];
        for (var i = 0; i < studentAccounts.length; i++) {
            if (ctClassId && studentAccounts[i].classId !== ctClassId) continue;
            filtered.push(studentAccounts[i]);
        }
        renderStudentTable("ctStudentsList", filtered, { showClass: false, filterId: "ctStudents" });
    }

    function renderTeacherStudents() {
        var user = Auth.getUser();
        var myClassIds = (user && user.classes) ? user.classes : [];
        var filtered = [];
        for (var i = 0; i < studentAccounts.length; i++) {
            if (myClassIds.length > 0 && myClassIds.indexOf(studentAccounts[i].classId) === -1) continue;
            filtered.push(studentAccounts[i]);
        }
        renderStudentTable("teacherStudentsList", filtered, { showClass: true, filterId: "teacherStudents" });
    }

    function renderCTCrossSubject() {
        var c = $("ctCrossSubjectContent");
        if (!c) return;
        var user = Auth.getUser();
        var ctClassId = user ? user.classId : null;
        refreshAttemptsFromFirestore(function() {
            var sa = [];
            for (var i = 0; i < allAttempts.length; i++) {
                if (ctClassId) {
                    var isClass = false;
                    for (var j = 0; j < studentAccounts.length; j++) {
                        if (studentAccounts[j].id === allAttempts[i].studentId && studentAccounts[j].classId === ctClassId) { isClass = true; break; }
                    }
                    if (isClass) sa.push(allAttempts[i]);
                } else {
                    sa.push(allAttempts[i]);
                }
            }
            if (sa.length === 0) { c.innerHTML = "<p>No quiz data yet for your class.</p>"; return; }
            var bySubject = {};
            for (var i = 0; i < sa.length; i++) {
                var sub = sa[i].subject || "General";
                if (!bySubject[sub]) bySubject[sub] = { attempts: 0, totalPct: 0, best: 0, students: {}, modes: {} };
                bySubject[sub].attempts++;
                bySubject[sub].totalPct += sa[i].percentage;
                if (sa[i].percentage > bySubject[sub].best) bySubject[sub].best = sa[i].percentage;
                bySubject[sub].students[sa[i].studentId] = true;
                var m = sa[i].mode || "practice";
                if (!bySubject[sub].modes[m]) bySubject[sub].modes[m] = 0;
                bySubject[sub].modes[m]++;
            }
            var h = '<div class="overview-cards">';
            var totalAttempts = sa.length;
            var avgAll = 0;
            for (var i = 0; i < sa.length; i++) avgAll += sa[i].percentage;
            avgAll = sa.length > 0 ? (avgAll / sa.length).toFixed(0) : 0;
            var uniqueStudents = {};
            for (var i = 0; i < sa.length; i++) uniqueStudents[sa[i].studentId] = true;
            h += '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + totalAttempts + '</div><div class="card-label">Total Attempts</div></div>';
            h += '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + avgAll + '%</div><div class="card-label">Class Average</div></div>';
            h += '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + Object.keys(uniqueStudents).length + '</div><div class="card-label">Active Students</div></div>';
            h += '</div>';
            h += '<div class="chart-section"><h4>&#128218; Performance by Subject</h4>';
            h += '<table class="history-table"><thead><tr><th>Subject</th><th>Avg %</th><th>Best %</th><th>Attempts</th><th>Students</th></tr></thead><tbody>';
            var subjects = Object.keys(bySubject).sort();
            for (var i = 0; i < subjects.length; i++) {
                var s = bySubject[subjects[i]];
                var avg = (s.totalPct / s.attempts).toFixed(1);
                var cls = avg >= 70 ? "color:var(--success)" : avg >= 50 ? "color:var(--accent)" : "color:var(--error)";
                h += '<tr><td><strong>' + subjects[i] + '</strong></td><td style="' + cls + ';font-weight:700;">' + avg + '%</td><td>' + s.best + '%</td><td>' + s.attempts + '</td><td>' + Object.keys(s.students).length + '</td></tr>';
            }
            h += '</tbody></table></div>';
            h += '<div class="chart-section"><h4>&#128202; Mode Breakdown Across Subjects</h4>';
            var globalModes = {};
            for (var i = 0; i < sa.length; i++) {
                var m = sa[i].mode || "practice";
                if (!globalModes[m]) globalModes[m] = 0;
                globalModes[m]++;
            }
            h += '<div style="display:flex;gap:12px;flex-wrap:wrap;">';
            for (var m in globalModes) {
                h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 16px;border-radius:8px;font-size:13px;"><strong>' + globalModes[m] + '</strong> ' + (MODE_LABELS[m] || m) + '</div>';
            }
            h += '</div></div>';
            var perStudent = {};
            for (var i = 0; i < sa.length; i++) {
                var sid = sa[i].studentId;
                if (!perStudent[sid]) perStudent[sid] = { name: sid, total: 0, sum: 0, subjects: {} };
                perStudent[sid].total++;
                perStudent[sid].sum += sa[i].percentage;
                var sub = sa[i].subject || "General";
                if (!perStudent[sid].subjects[sub]) perStudent[sid].subjects[sub] = { sum: 0, n: 0 };
                perStudent[sid].subjects[sub].sum += sa[i].percentage;
                perStudent[sid].subjects[sub].n++;
            }
            h += '<div class="chart-section"><h4>&#128100; Student Performance Summary</h4>';
            h += '<table class="history-table"><thead><tr><th>Student</th><th>Overall Avg</th><th>Attempts</th>';
            for (var i = 0; i < subjects.length; i++) h += '<th>' + subjects[i] + '</th>';
            h += '</tr></thead><tbody>';
            var sids = Object.keys(perStudent).sort();
            for (var i = 0; i < sids.length; i++) {
                var st = perStudent[sids[i]];
                var overallAvg = (st.sum / st.total).toFixed(0);
                var cls = overallAvg >= 70 ? "color:var(--success)" : overallAvg >= 50 ? "color:var(--accent)" : "color:var(--error)";
                h += '<tr><td><strong>' + sids[i] + '</strong></td><td style="' + cls + ';font-weight:700;">' + overallAvg + '%</td><td>' + st.total + '</td>';
                for (var j = 0; j < subjects.length; j++) {
                    var subData = st.subjects[subjects[j]];
                    if (subData) {
                        var subAvg = (subData.sum / subData.n).toFixed(0);
                        var subCls = subAvg >= 70 ? "color:var(--success)" : subAvg >= 50 ? "color:var(--accent)" : "color:var(--error)";
                        h += '<td style="' + subCls + ';">' + subAvg + '% (' + subData.n + ')</td>';
                    } else {
                        h += '<td style="color:var(--text-muted);">-</td>';
                    }
                }
                h += '</tr>';
            }
            h += '</tbody></table></div>';
            c.innerHTML = h;
        });
    }

    function renderCTAttendance() {
        var c = $("ctAttendanceContent");
        if (!c) return;
        c.innerHTML = '<p>Select a date and click "Mark Attendance" to record attendance.</p>';
    }

    function markAttendance() {
        var dl = $("attDate");
        if (dl) dl.value = new Date().toISOString().split("T")[0];
        var lc = $("attendanceStudentList");
        if (!lc) return;
        var h = "";
        for (var i = 0; i < studentAccounts.length; i++) {
            var s = studentAccounts[i];
            var className = "";
            for (var j = 0; j < classes.length; j++) {
                if (classes[j].id === s.classId) { className = classes[j].name; break; }
            }
            h += '<label class="attendance-item"><span>' + s.name + ' (' + className + ')</span><select class="att-status" data-student="' + s.id + '"><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option></select></label>';
        }
        lc.innerHTML = h;
        $("attendanceModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function saveAttendance(e) {
        e.preventDefault();
        var date = $("attDate").value;
        var rec = {};
        var sels = document.querySelectorAll(".att-status");
        for (var i = 0; i < sels.length; i++) rec[sels[i].dataset.student] = sels[i].value;
        var found = false;
        for (var i = 0; i < attendance.length; i++) { if (attendance[i].date === date) { attendance[i].records = rec; found = true; break; } }
        if (!found) attendance.push({ date: date, records: rec });
        saveAll();
        try { if (typeof db !== "undefined") db.collection("attendance").doc(date).set({ date: date, records: rec }); } catch(e) {}
        closeModal(); renderCTAttendance();
    }

    function showParentTab(tab) {
        var map = { progress: 0, assignments: 1, results: 2, attendance: 3 };
        var ids = ["parentProgressTab", "parentAssignmentsTab", "parentResultsTab", "parentAttendanceTab"];
        for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) el.style.display = "none"; }
        activateTab("#parentDashboard", map[tab]);
        if (tab === "progress") { $("parentProgressTab").style.display = "block"; renderParentProgress(); }
        else if (tab === "assignments") { $("parentAssignmentsTab").style.display = "block"; renderParentAssignments(); }
        else if (tab === "results") { $("parentResultsTab").style.display = "block"; renderParentResults(); }
        else if (tab === "attendance") { $("parentAttendanceTab").style.display = "block"; renderParentAttendance(); }
    }

    function renderParentProgress() {
        var c = $("parentProgressContent");
        if (!c) return;
        var user = Auth.getUser();
        var childId = user ? user.childId : null;
        var my = [];
        for (var i = 0; i < allAttempts.length; i++) { if (allAttempts[i].studentId === childId) my.push(allAttempts[i]); }
        if (my.length === 0) { c.innerHTML = '<div class="empty-state"><h4>No progress data yet</h4><p>Your child hasn\'t completed any quizzes yet.</p></div>'; return; }
        var avg = 0, best = 0, totalQ = 0;
        for (var i = 0; i < my.length; i++) { avg += my[i].percentage; if (my[i].percentage > best) best = my[i].percentage; totalQ += my[i].total; }
        avg = avg / my.length;
        var h = '<div class="analytics-grid">' +
            '<div class="analytics-card"><h4>Total Quizzes</h4><div class="analytics-value">' + my.length + '</div></div>' +
            '<div class="analytics-card"><h4>Average Score</h4><div class="analytics-value">' + avg.toFixed(0) + '%</div></div>' +
            '<div class="analytics-card"><h4>Best Score</h4><div class="analytics-value">' + best.toFixed(0) + '%</div></div>' +
            '<div class="analytics-card"><h4>Questions Done</h4><div class="analytics-value">' + totalQ + '</div></div>' +
            '</div>';
        var subs = {};
        for (var i = 0; i < my.length; i++) {
            var s = my[i].subject;
            if (!subs[s]) subs[s] = { n: 0, sum: 0 };
            subs[s].n++; subs[s].sum += my[i].percentage;
        }
        h += '<div class="panel-card"><h3>&#128202; Performance by Subject</h3>';
        for (var s in subs) {
            var pct = Math.round(subs[s].sum / subs[s].n);
            var cls = pct >= 70 ? "good" : pct >= 50 ? "avg" : "bad";
            h += renderBar(s, pct, cls);
        }
        h += '</div>';
        var topics = {};
        for (var i = 0; i < my.length; i++) {
            var tp = my[i].topicPerformance || {};
            for (var t in tp) {
                if (!topics[t]) topics[t] = { correct: 0, total: 0 };
                topics[t].correct += tp[t].correct;
                topics[t].total += tp[t].total;
            }
        }
        if (Object.keys(topics).length > 0) {
            h += '<div class="panel-card"><h3>&#128200; Performance by Topic</h3>';
            var sorted = [];
            for (var t in topics) sorted.push({ name: t, pct: Math.round(topics[t].correct / topics[t].total * 100), correct: topics[t].correct, total: topics[t].total });
            sorted.sort(function(a, b) { return b.pct - a.pct; });
            for (var i = 0; i < sorted.length; i++) {
                var cls = sorted[i].pct >= 70 ? "good" : sorted[i].pct >= 50 ? "avg" : "bad";
                h += renderBar(sorted[i].name + " (" + sorted[i].correct + "/" + sorted[i].total + ")", sorted[i].pct, cls);
            }
            h += '</div>';
        }
        h += '<div class="panel-card"><h3>&#128197; Recent Attempts</h3>';
        h += '<table class="history-table"><thead><tr><th>Date</th><th>Subject</th><th>Score</th><th>%</th></tr></thead><tbody>';
        for (var i = my.length - 1; i >= Math.max(0, my.length - 10); i--) {
            var d = new Date(my[i].timestamp);
            h += '<tr><td>' + d.toLocaleDateString() + '</td><td>' + my[i].subject + '</td><td>' + my[i].score + '/' + my[i].total + '</td><td><strong>' + my[i].percentage + '%</strong></td></tr>';
        }
        h += '</tbody></table></div>';
        c.innerHTML = h;
    }

    function renderParentAssignments() {
        var c = $("parentAssignmentsContent");
        if (!c) return;
        var user = Auth.getUser();
        var childId = user ? user.childId : null;
        var sc = null;
        for (var i = 0; i < classes.length; i++) {
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].id === childId && studentAccounts[j].classId === classes[i].id) { sc = classes[i]; break; }
            }
            if (sc) break;
        }
        if (!sc) { c.innerHTML = "<p>No class info found.</p>"; return; }
        var my = [];
        for (var i = 0; i < assignments.length; i++) { if (assignments[i].classId === sc.id) my.push(assignments[i]); }
        if (my.length === 0) { c.innerHTML = "<p>No assignments yet.</p>"; return; }
        var h = '<table><thead><tr><th>Title</th><th>Subject</th><th>Due Date</th><th>Questions</th></tr></thead><tbody>';
        for (var i = 0; i < my.length; i++) {
            var od = new Date(my[i].dueDate) < new Date();
            h += '<tr><td>' + my[i].title + '</td><td>' + my[i].subject + '</td><td>' + my[i].dueDate + (od ? ' <span class="badge badge-hard">Overdue</span>' : '') + '</td><td>' + my[i].questions.length + '</td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function renderParentResults() {
        var c = $("parentResultsContent");
        if (!c) return;
        var user = Auth.getUser();
        var childId = user ? user.childId : null;
        var my = [];
        for (var i = 0; i < allAttempts.length; i++) { if (allAttempts[i].studentId === childId) my.push(allAttempts[i]); }
        if (my.length === 0) { c.innerHTML = "<p>No results yet.</p>"; return; }
        my.sort(function(a, b) { return new Date(b.timestamp) - new Date(a.timestamp); });
        var h = '<table><thead><tr><th>Date</th><th>Subject</th><th>Score</th><th>Percentage</th></tr></thead><tbody>';
        for (var i = 0; i < my.length; i++) {
            h += '<tr><td>' + new Date(my[i].timestamp).toLocaleDateString() + '</td><td>' + my[i].subject + '</td><td>' + my[i].score + '/' + my[i].total + '</td><td>' + my[i].percentage + '%</td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function renderParentAttendance() {
        var c = $("parentAttendanceContent");
        if (!c) return;
        var user = Auth.getUser();
        var cid = user ? user.childId : null;
        var rec = [];
        for (var i = 0; i < attendance.length; i++) {
            if (attendance[i].records && attendance[i].records[cid]) rec.push({ date: attendance[i].date, status: attendance[i].records[cid] });
        }
        if (rec.length === 0) { c.innerHTML = "<p>No attendance records.</p>"; return; }
        rec.sort(function(a, b) { return new Date(b.date) - new Date(a.date); });
        var pr = 0, ab = 0, lt = 0;
        for (var i = 0; i < rec.length; i++) { if (rec[i].status === "present") pr++; else if (rec[i].status === "absent") ab++; else lt++; }
        var h = '<div class="analytics-card"><h4>Attendance Summary</h4><p>Present: <strong>' + pr + '</strong></p><p>Absent: <strong>' + ab + '</strong></p><p>Late: <strong>' + lt + '</strong></p><p>Rate: <strong>' + (rec.length > 0 ? (pr / rec.length * 100).toFixed(1) : 0) + '%</strong></p></div>';
        h += '<table><thead><tr><th>Date</th><th>Status</th></tr></thead><tbody>';
        for (var i = 0; i < rec.length; i++) {
            var sc = rec[i].status === "present" ? "badge-easy" : rec[i].status === "late" ? "badge-medium" : "badge-hard";
            h += '<tr><td>' + rec[i].date + '</td><td><span class="badge ' + sc + '">' + rec[i].status + '</span></td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function showPrincipalTab(tab) {
        var map = { school: 0, classes: 1, teachers: 2, students: 3, analytics: 4 };
        var ids = ["principalSchoolTab", "principalClassesTab", "principalTeachersTab", "principalStudentsTab", "principalAnalyticsTab"];
        for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) el.style.display = "none"; }
        activateTab("#principalDashboard", map[tab]);
        if (tab === "school") { $("principalSchoolTab").style.display = "block"; renderPrincipalSchool(); }
        else if (tab === "classes") { $("principalClassesTab").style.display = "block"; renderPrincipalClasses(); }
        else if (tab === "teachers") { $("principalTeachersTab").style.display = "block"; renderPrincipalTeachers(); }
        else if (tab === "students") { $("principalStudentsTab").style.display = "block"; renderPrincipalStudents(); }
        else if (tab === "analytics") { $("principalAnalyticsTab").style.display = "block"; renderPrincipalAnalytics(); }
    }

    function renderPrincipalSchool() {
        var c = $("principalSchoolContent");
        if (!c) return;
        var ts = studentAccounts.length;
        var tc = teachers.length;
        var tq = questions.length;
        var ta = allAttempts.length;
        var avg = ta > 0 ? allAttempts.reduce(function(s, a) { return s + a.percentage; }, 0) / ta : 0;
        var h = '<div class="overview-cards">' +
            '<div class="overview-card classes"><div class="card-icon">&#127979;</div><div class="card-value">' + classes.length + '</div><div class="card-label">Classes</div></div>' +
            '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + ts + '</div><div class="card-label">Students</div></div>' +
            '<div class="overview-card teachers"><div class="card-icon">&#128105;&#8205;&#127979;</div><div class="card-value">' + tc + '</div><div class="card-label">Teachers</div></div>' +
            '<div class="overview-card questions"><div class="card-icon">&#128218;</div><div class="card-value">' + tq + '</div><div class="card-label">Questions</div></div>' +
            '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + ta + '</div><div class="card-label">Quizzes Taken</div></div>' +
            '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + avg.toFixed(0) + '%</div><div class="card-label">Average Score</div></div>' +
            '</div>';
        c.innerHTML = h;
    }

    function renderPrincipalClasses() {
        var c = $("principalClassesContent");
        if (!c) return;
        var h = '<table><thead><tr><th>Class</th><th>Grade</th><th>Section</th><th>Students</th></tr></thead><tbody>';
        for (var i = 0; i < classes.length; i++) {
            var count = 0;
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].classId === classes[i].id) count++;
            }
            h += '<tr><td>' + classes[i].name + '</td><td>' + classes[i].grade + '</td><td>' + classes[i].section + '</td><td>' + count + '</td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    function renderPrincipalTeachers() {
        var c = $("principalTeachersContent");
        if (!c) return;
        if (teachers.length === 0) { c.innerHTML = "<p>No teachers added yet.</p>"; return; }
        var h = '<table><thead><tr><th>Name</th><th>Class</th><th>Subjects</th><th>Role</th><th>Actions</th></tr></thead><tbody>';
        for (var i = 0; i < teachers.length; i++) {
            var t = teachers[i];
            var roleLabel = "";
            if (t.isClassTeacher) roleLabel = "Class Teacher";
            else roleLabel = "Subject Teacher";
            var cs = t.classSubjects || {};
            var csText = [];
            for (var cid in cs) {
                var className = cid;
                for (var k = 0; k < classes.length; k++) {
                    if (classes[k].id === cid) { className = classes[k].name; break; }
                }
                csText.push(className + ": " + cs[cid].join(", "));
            }
            h += '<tr><td><strong>' + t.name + '</strong>';
            h += '<br><span style="font-size:11px;color:var(--text-muted);">ID: ' + t.id + ' &bull; Pass: ' + (t.password || "-") + '</span>';
            h += '</td><td style="font-size:12px;">' + (csText.join("<br>") || "-") + '</td><td>' + roleLabel + '</td><td><button onclick="editTeacher(\'' + t.id + '\')" class="action-btn">Edit</button> <button onclick="resetTeacherPassword(\'' + t.id + '\')" class="action-btn danger">Reset Pass</button> <button onclick="deleteTeacher(\'' + t.id + '\')" class="action-btn danger">Delete</button></td></tr>';
        }
        c.innerHTML = h + '</tbody></table>';
    }

    var csPairs = [];

    function initCsDropdowns() {
        var classSel = $("tmCsClass");
        var subSel = $("tmCsSubject");
        if (!classSel || !subSel) return;
        classSel.innerHTML = '<option value="">Select class</option>';
        for (var i = 0; i < classes.length; i++) {
            classSel.innerHTML += '<option value="' + classes[i].id + '">' + classes[i].name + '</option>';
        }
        var allSubjects = ["Computer Science", "Physics", "Chemistry", "Biology", "Mathematics", "English", "Urdu", "Islamiyat", "Pakistan Studies"];
        var subjectLabels = { "Computer Science": "CS", "Physics": "Physics", "Chemistry": "Chemistry", "Biology": "Biology", "Mathematics": "Maths", "English": "English", "Urdu": "Urdu", "Islamiyat": "Islamiyat", "Pakistan Studies": "Pak Studies" };
        subSel.innerHTML = '<option value="">Select subject</option>';
        for (var i = 0; i < allSubjects.length; i++) {
            subSel.innerHTML += '<option value="' + allSubjects[i] + '">' + (subjectLabels[allSubjects[i]] || allSubjects[i]) + '</option>';
        }
    }

    function renderCsPairs() {
        var c = $("tmCsPairs");
        if (!c) return;
        if (csPairs.length === 0) { c.innerHTML = ""; return; }
        var h = '<table style="width:100%;font-size:12px;border-collapse:collapse;"><tbody>';
        for (var i = 0; i < csPairs.length; i++) {
            var className = csPairs[i].className || csPairs[i].classId;
            h += '<tr style="background:var(--bg-tertiary,#e2e8f0);border-radius:4px;">';
            h += '<td style="padding:5px 8px;border-radius:4px 0 0 4px;"><strong>' + className + '</strong></td>';
            h += '<td style="padding:5px 8px;">' + csPairs[i].subject + '</td>';
            h += '<td style="padding:5px 8px;text-align:right;border-radius:0 4px 4px 0;"><button type="button" onclick="removeCsPair(' + i + ')" style="background:none;border:none;color:var(--error,#ef4444);cursor:pointer;font-size:14px;">&times;</button></td>';
            h += '</tr>';
        }
        h += '</tbody></table>';
        c.innerHTML = h;
    }

    function addCsPair() {
        var classSel = $("tmCsClass");
        var subSel = $("tmCsSubject");
        var classId = classSel.value;
        var subject = subSel.value;
        if (!classId || !subject) { alert("Select both class and subject."); return; }
        for (var i = 0; i < csPairs.length; i++) {
            if (csPairs[i].classId === classId && csPairs[i].subject === subject) { alert("Already added."); return; }
        }
        var className = classSel.options[classSel.selectedIndex].text;
        csPairs.push({ classId: classId, className: className, subject: subject });
        renderCsPairs();
        toggleCTClassField();
        classSel.value = "";
        subSel.value = "";
    }

    function removeCsPair(idx) {
        csPairs.splice(idx, 1);
        renderCsPairs();
        toggleCTClassField();
    }

    function getCsPairsMap() {
        var map = {};
        for (var i = 0; i < csPairs.length; i++) {
            if (!map[csPairs[i].classId]) map[csPairs[i].classId] = [];
            if (map[csPairs[i].classId].indexOf(csPairs[i].subject) === -1) map[csPairs[i].classId].push(csPairs[i].subject);
        }
        return map;
    }

    function toggleCTClassField() {
        var isCT = $("tmIsClassTeacher").checked;
        $("tmClassTeacherField").style.display = isCT ? "block" : "none";
        if (isCT) {
            var sel = $("tmClassTeacherSelect");
            sel.innerHTML = '<option value="">Select class</option>';
            var added = {};
            for (var i = 0; i < csPairs.length; i++) {
                if (!added[csPairs[i].classId]) {
                    added[csPairs[i].classId] = true;
                    sel.innerHTML += '<option value="' + csPairs[i].classId + '">' + csPairs[i].className + '</option>';
                }
            }
        }
    }

    function showAddTeacherModal() {
        $("teacherForm").reset();
        $("tmEditId").value = "";
        $("tmIsClassTeacher").checked = false;
        $("tmClassTeacherField").style.display = "none";
        $("teacherModalTitle").textContent = "Add Teacher";
        csPairs = [];
        renderCsPairs();
        initCsDropdowns();
        $("teacherModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function editTeacher(tid) {
        var t = null;
        for (var i = 0; i < teachers.length; i++) { if (teachers[i].id === tid) { t = teachers[i]; break; } }
        if (!t) return;
        initCsDropdowns();
        $("tmEditId").value = t.id;
        $("tmName").value = t.name;
        var cs = t.classSubjects || {};
        if (Object.keys(cs).length === 0 && t.subjects && t.classes) {
            for (var i = 0; i < t.classes.length; i++) cs[t.classes[i]] = t.subjects.slice();
        }
        csPairs = [];
        for (var cid in cs) {
            var className = cid;
            for (var k = 0; k < classes.length; k++) { if (classes[k].id === cid) { className = classes[k].name; break; } }
            for (var j = 0; j < cs[cid].length; j++) {
                csPairs.push({ classId: cid, className: className, subject: cs[cid][j] });
            }
        }
        renderCsPairs();
        $("tmIsClassTeacher").checked = t.isClassTeacher === true;
        toggleCTClassField();
        if (t.isClassTeacher && t.classTeacherOf && t.classTeacherOf.length > 0) {
            $("tmClassTeacherSelect").value = t.classTeacherOf[0];
        }
        $("teacherModalTitle").textContent = "Edit Teacher";
        $("teacherModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function deleteTeacher(tid) {
        if (!confirm("Delete this teacher?")) return;
        teachers = teachers.filter(function(t) { return t.id !== tid; });
        var removed = [];
        assignments = assignments.filter(function(a) { if (a.createdBy === tid) { removed.push(a.id); return false; } return true; });
        saveAll();
        deleteFromFirestore("teachers", tid);
        for (var i = 0; i < removed.length; i++) deleteFromFirestore("assignments", removed[i]);
        renderPrincipalTeachers();
    }

    function exportTeachers() {
        if (teachers.length === 0) { alert("No teachers to export."); return; }
        var header = "ID,Name,Password,Role,Class-Subjects\n";
        var rows = "";
        for (var i = 0; i < teachers.length; i++) {
            var t = teachers[i];
            var role = t.isClassTeacher ? "Class Teacher" : "Subject Teacher";
            var cs = t.classSubjects || {};
            var csParts = [];
            for (var cid in cs) {
                var className = cid;
                for (var k = 0; k < classes.length; k++) {
                    if (classes[k].id === cid) { className = classes[k].name; break; }
                }
                csParts.push(className + ": " + cs[cid].join("/"));
            }
            var csText = csParts.join("; ");
            rows += '"' + t.id + '","' + t.name + '","' + (t.password || "") + '","' + role + '","' + csText + '"\n';
        }
        var blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = "teachers-login-info.csv";
        link.click();
        URL.revokeObjectURL(url);
    }

    function saveTeacher(e) {
        e.preventDefault();
        var editId = $("tmEditId").value;
        var name = $("tmName").value.trim();
        var classSubjects = getCsPairsMap();
        var classIds = Object.keys(classSubjects);
        var allSubjects = [];
        for (var cid in classSubjects) {
            for (var i = 0; i < classSubjects[cid].length; i++) {
                if (allSubjects.indexOf(classSubjects[cid][i]) === -1) allSubjects.push(classSubjects[cid][i]);
            }
        }
        var isClassTeacher = $("tmIsClassTeacher").checked;
        var classTeacherOf = [];
        if (isClassTeacher) {
            var ctVal = $("tmClassTeacherSelect").value;
            if (ctVal) classTeacherOf.push(ctVal);
        }
        if (classIds.length === 0) { alert("Please assign at least one class with subjects."); return; }
        if (allSubjects.length === 0) { alert("Please select at least one subject for the assigned class(es)."); return; }
        var teacherObj = null;
        if (editId) {
            for (var i = 0; i < teachers.length; i++) {
                if (teachers[i].id === editId) {
                    teachers[i].name = name;
                    teachers[i].classSubjects = classSubjects;
                    teachers[i].subjects = allSubjects;
                    teachers[i].subject = allSubjects[0] || "";
                    teachers[i].classes = classIds;
                    teachers[i].classId = classIds[0] || "";
                    teachers[i].isSubjectTeacher = true;
                    teachers[i].isClassTeacher = isClassTeacher;
                    teachers[i].classTeacherOf = classTeacherOf;
                    teacherObj = teachers[i];
                    break;
                }
            }
        } else {
            var tid = generateTeacherId(name);
            var password = generateRandomPassword();
            teacherObj = { id: tid, name: name, classSubjects: classSubjects, subjects: allSubjects, subject: allSubjects[0] || "", classes: classIds, classId: classIds[0] || "", password: password, isSubjectTeacher: true, isClassTeacher: isClassTeacher, classTeacherOf: classTeacherOf, createdAt: Date.now() };
            teachers.push(teacherObj);
            Auth.provisionAccount(tid.toLowerCase() + "@imsg.edu.pk", password + "!Aa1");
            alert("Teacher added!\n\nID: " + tid + "\nPassword: " + password + "\n\nShare these with the teacher.");
        }
        saveAll();
        if (teacherObj) {
            saveTeacherToFirestore(teacherObj, function(ok) {
                if (!ok) alert("Warning: Teacher saved locally but cloud sync failed. Data may not appear on other devices.");
            });
        }
        closeModal(); renderPrincipalTeachers();
    }

    function renderPrincipalStudents() {
        renderStudentTable("principalStudentsContent", studentAccounts, { showClass: true, showReset: true, filterId: "principalStudents" });
    }

    // Password-reset authorization (role matrix): a student's password is
    // resettable by the principal and by the class teacher of the
    // student's class; a teacher's password by the principal only. The
    // class list is derived exactly as login and the credential export
    // derive it (classTeacherOf, falling back to classId) so the guard,
    // the rendered buttons and the data scope cannot disagree.
    function canResetStudentPassword(student) {
        var user = Auth.getUser();
        if (!user || !student) return false;
        if (user.role === "principal") return true;
        if (user.role !== "classteacher") return false;
        var myClasses = (user.classTeacherOf && user.classTeacherOf.length) ? user.classTeacherOf
            : (user.classId ? [user.classId] : []);
        return myClasses.indexOf(student.classId) !== -1;
    }

    function canResetTeacherPassword() {
        var user = Auth.getUser();
        return !!user && user.role === "principal";
    }

    function showStudentPassword(sid) {
        var student = null;
        for (var i = 0; i < studentAccounts.length; i++) {
            if (studentAccounts[i].id === sid) { student = studentAccounts[i]; break; }
        }
        if (!student) return;
        if (!canResetStudentPassword(student)) { alert("You are not authorized to view this student's password."); return; }
        alert("Student: " + student.name + "\nID: " + student.id + "\nPassword: " + student.password);
    }

    // One place reports every reset outcome: the profile write and the
    // Firebase Auth password change are two separate operations, so the
    // user must be told when only the first one succeeded.
    function reportPasswordReset(status, detail) {
        if (status === "updated" || status === "created") {
            alert("Password reset!\n\n" + detail);
            return;
        }
        alert("Password saved, but the Firebase Auth password could not be updated.\n\n" + detail +
            "\n\nThat account cannot be signed into from a new device until it is fixed. In the Firebase console delete the user, then sign in once to recreate it under the new password.");
    }

    function resetStudentPassword(sid) {
        var student = null;
        for (var i = 0; i < studentAccounts.length; i++) {
            if (studentAccounts[i].id === sid) { student = studentAccounts[i]; break; }
        }
        if (!student) return;
        if (!canResetStudentPassword(student)) { alert("You are not authorized to reset this student's password."); return; }
        var oldPass = student.password || "";
        var newPass = generateRandomPassword();
        if (!confirm("Reset password for " + student.name + " (" + sid + ")?\n\nNew password: " + newPass)) return;
        student.password = newPass;
        saveAll(); pushStudentToFirestore(student);
        refreshStudentLists();
        Auth.updateAccountPassword(sid.toLowerCase() + "@imsg.edu.pk", oldPass, newPass, function(status) {
            reportPasswordReset(status, "ID: " + sid + "\nNew Password: " + newPass);
        });
    }

    // Principal-only: teachers' passwords are not resettable by class or
    // subject teachers. Persists the profile the same way saveTeacher does,
    // then syncs the Firebase Auth password on a throwaway instance.
    function resetTeacherPassword(tid) {
        if (!canResetTeacherPassword()) { alert("Only the principal can reset teacher passwords."); return; }
        var teacher = null;
        for (var i = 0; i < teachers.length; i++) {
            if (teachers[i].id === tid) { teacher = teachers[i]; break; }
        }
        if (!teacher) return;
        var oldPass = teacher.password || "";
        var newPass = generateRandomPassword();
        if (!confirm("Reset password for " + teacher.name + " (" + tid + ")?\n\nNew password: " + newPass)) return;
        teacher.password = newPass;
        saveAll();
        saveTeacherToFirestore(teacher, function(ok) {
            if (!ok) alert("Warning: Password saved locally but cloud sync failed. Data may not appear on other devices.");
        });
        renderPrincipalTeachers();
        Auth.updateAccountPassword(tid.toLowerCase() + "@imsg.edu.pk", oldPass, newPass, function(status) {
            reportPasswordReset(status, "ID: " + tid + "\nNew Password: " + newPass);
        });
    }

    function exportStudentCredentials() {
        doExportCredentials();
    }

    // Pure: credential rows for the CURRENT user's role scope.
    // principal -> every student; classteacher -> only her class(es)
    // (classTeacherOf, falling back to classId); anyone else -> null
    // (not allowed). Returns the sheet rows (header + one per student).
    function oeCredentialExportRows() {
        var user = Auth.getUser();
        if (!user) return null;
        var list = studentAccounts.slice(), i, j;
        if (user.role === "classteacher") {
            var myClasses = (user.classTeacherOf && user.classTeacherOf.length) ? user.classTeacherOf
                : (user.classId ? [user.classId] : []);
            list = [];
            for (i = 0; i < studentAccounts.length; i++) {
                if (myClasses.indexOf(studentAccounts[i].classId) === -1) continue;
                list.push(studentAccounts[i]);
            }
        } else if (user.role !== "principal") {
            return null;
        }
        var data = [["Student ID", "Name", "Father Name", "Class", "Roll No", "Password"]];
        for (i = 0; i < list.length; i++) {
            var s = list[i];
            var className = "";
            for (j = 0; j < classes.length; j++) { if (classes[j].id === s.classId) { className = classes[j].name; break; } }
            data.push([s.id, s.name, s.fatherName || "", className, s.rollNo || "", s.password]);
        }
        return data;
    }

    function doExportCredentials() {
        var data = oeCredentialExportRows();
        if (!data) { alert("Only Admin and Class Teachers can export student credentials."); return; }
        if (data.length <= 1) { alert("No students to export."); return; }
        if (typeof XLSX !== "undefined") {
            var ws = XLSX.utils.aoa_to_sheet(data);
            ws["!cols"] = [{ wch: 15 }, { wch: 20 }, { wch: 20 }, { wch: 10 }, { wch: 10 }, { wch: 12 }];
            var wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Credentials");
            XLSX.writeFile(wb, "student_credentials.xlsx");
        } else {
            alert("SheetJS library not loaded.");
        }
    }

    function showCreateStudentModal() {
        $("studentForm").reset();
        $("smEditId").value = "";
        var infoDiv = $("smGeneratedInfo");
        if (infoDiv) infoDiv.style.display = "none";
        $("studentModalTitle").textContent = "Add Student";
        var sel = $("smClassId");
        sel.innerHTML = "";
        for (var i = 0; i < classes.length; i++) {
            sel.innerHTML += '<option value="' + classes[i].id + '">' + classes[i].name + '</option>';
        }
        updateStudentPreview();
        $("studentModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function updateStudentPreview() {
        var classId = $("smClassId").value;
        var rollNo = $("smRollNo").value;
        var infoDiv = $("smGeneratedInfo");
        if (!classId || !rollNo || !infoDiv) { if (infoDiv) infoDiv.style.display = "none"; return; }
        var classObj = null;
        for (var i = 0; i < classes.length; i++) { if (classes[i].id === classId) { classObj = classes[i]; break; } }
        if (!classObj) { infoDiv.style.display = "none"; return; }
        var sid = generateStudentId(classObj, parseInt(rollNo));
        $("smPreviewId").textContent = "Student ID: " + sid;
        $("smPreviewPass").textContent = "Password: (auto-generated 8-digit)";
        infoDiv.style.display = "block";
    }

    function editStudentAccount(sid) {
        var s = null;
        for (var i = 0; i < studentAccounts.length; i++) {
            if (studentAccounts[i].id === sid) { s = studentAccounts[i]; break; }
        }
        if (!s) return;
        $("smEditId").value = s.id;
        $("smName").value = s.name;
        $("smFatherName").value = s.fatherName || "";
        $("smRollNo").value = s.rollNo || "";
        $("studentModalTitle").textContent = "Edit Student";
        var infoDiv = $("smGeneratedInfo");
        if (infoDiv) infoDiv.style.display = "none";
        var sel = $("smClassId");
        sel.innerHTML = "";
        for (var i = 0; i < classes.length; i++) {
            var selected = classes[i].id === s.classId ? " selected" : "";
            sel.innerHTML += '<option value="' + classes[i].id + '"' + selected + '>' + classes[i].name + '</option>';
        }
        $("studentModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function saveStudentAccount(e) {
        e.preventDefault();
        var editId = $("smEditId").value;
        var name = $("smName").value.trim();
        var fatherName = $("smFatherName").value.trim();
        var classId = $("smClassId").value;
        var rollNo = parseInt($("smRollNo").value);
        if (!name || !fatherName || !classId || !rollNo) { alert("Please fill in all fields."); return; }
        var classObj = null;
        for (var i = 0; i < classes.length; i++) { if (classes[i].id === classId) { classObj = classes[i]; break; } }
        if (!classObj) { alert("Invalid class selected."); return; }
        var studentToSave = null;
        if (editId) {
            for (var i = 0; i < studentAccounts.length; i++) {
                if (studentAccounts[i].id === editId) {
                    studentAccounts[i].name = name;
                    studentAccounts[i].fatherName = fatherName;
                    studentAccounts[i].classId = classId;
                    studentAccounts[i].rollNo = rollNo;
                    studentToSave = studentAccounts[i];
                    break;
                }
            }
        } else {
            var newId = generateStudentId(classObj, rollNo);
            for (var i = 0; i < studentAccounts.length; i++) {
                if (studentAccounts[i].id === newId) { alert("A student with ID " + newId + " already exists in this class!"); return; }
            }
            var newPass = generateRandomPassword();
            var newStudent = { id: newId, name: name, fatherName: fatherName, classId: classId, rollNo: rollNo, password: newPass };
            studentAccounts.push(newStudent);
            studentToSave = newStudent;
            var email = newId.toLowerCase() + "@imsg.edu.pk";
            Auth.provisionAccount(email, newPass + "!Aa1");
            alert("Student created!\n\nID: " + newId + "\nPassword: " + newPass + "\n\nPlease share these credentials with the student.");
        }
        saveAll(); if (studentToSave) pushStudentToFirestore(studentToSave);
        closeModal();
        refreshStudentLists();
    }

    function deleteStudentAccount(sid) {
        if (!confirm("Delete student account " + sid + "?")) return;
        for (var i = 0; i < studentAccounts.length; i++) {
            if (studentAccounts[i].id === sid) { studentAccounts.splice(i, 1); break; }
        }
        if (deletedIds.indexOf(sid) === -1) deletedIds.push(sid);
        saveAll(); deleteFromFirestore("students", sid);
        refreshStudentLists();
    }

    function refreshStudentLists() {
        var role = Auth.getRole();
        if (role === "principal") renderPrincipalStudents();
        if (role === "classteacher") renderCTStudents();
        if (role === "teacher") renderTeacherStudents();
    }

    function renderPrincipalAnalytics() {
        var c = $("principalAnalyticsContent");
        if (!c) return;
        renderPrincipalAnalyticsContent();
        refreshAdminData(function() { renderPrincipalAnalyticsContent(); });
    }

    function renderPrincipalAnalyticsContent() {
        var c = $("principalAnalyticsContent");
        if (!c) return;
        var totalStudents = studentAccounts.length;
        var activeStudents = 0;
        var dormantStudents = 0;
        var thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
        var recentAttemptStudents = {};
        for (var i = 0; i < allAttempts.length; i++) {
            var ts = allAttempts[i].timestamp ? new Date(allAttempts[i].timestamp).getTime() : 0;
            if (ts >= thirtyDaysAgo) recentAttemptStudents[allAttempts[i].studentId] = true;
        }
        activeStudents = Object.keys(recentAttemptStudents).length;
        dormantStudents = totalStudents - activeStudents;
        var ta = allAttempts.length;
        var avg = ta > 0 ? allAttempts.reduce(function(s, a) { return s + a.percentage; }, 0) / ta : 0;
        var h = '<div class="overview-cards">' +
            '<div class="overview-card students"><div class="card-icon">&#128100;</div><div class="card-value">' + totalStudents + '</div><div class="card-label">Total Students</div></div>' +
            '<div class="overview-card quizzes"><div class="card-icon">&#9989;</div><div class="card-value">' + activeStudents + '</div><div class="card-label">Active (30d)</div></div>' +
            '<div class="overview-card average"><div class="card-icon">&#128683;</div><div class="card-value">' + dormantStudents + '</div><div class="card-label">Dormant</div></div>' +
            '<div class="overview-card questions"><div class="card-icon">&#128221;</div><div class="card-value">' + ta + '</div><div class="card-label">Total Attempts</div></div>' +
            '</div>';
        h += '<div class="overview-cards">' +
            '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + avg.toFixed(0) + '%</div><div class="card-label">School Average</div></div>' +
            '<div class="overview-card questions"><div class="card-icon">&#128218;</div><div class="card-value">' + questions.length + '</div><div class="card-label">Question Bank</div></div>' +
            '<div class="overview-card classes"><div class="card-icon">&#127979;</div><div class="card-value">' + classes.length + '</div><div class="card-label">Classes</div></div>' +
            '<div class="overview-card teachers"><div class="card-icon">&#128105;&#8205;&#127979;</div><div class="card-value">' + teachers.length + '</div><div class="card-label">Teachers</div></div>' +
            '</div>';
        h += renderClassComparison();
        h += renderSubjectOverview();
        c.innerHTML = h;
    }

    function renderClassComparison() {
        if (classes.length === 0 || allAttempts.length === 0) return '';
        var classStats = {};
        for (var i = 0; i < classes.length; i++) {
            classStats[classes[i].id] = { name: classes[i].name, total: 0, sum: 0, students: {} };
        }
        for (var i = 0; i < allAttempts.length; i++) {
            var a = allAttempts[i];
            var studentClass = null;
            for (var j = 0; j < studentAccounts.length; j++) {
                if (studentAccounts[j].id === a.studentId) { studentClass = studentAccounts[j].classId; break; }
            }
            if (studentClass && classStats[studentClass]) {
                classStats[studentClass].total++;
                classStats[studentClass].sum += a.percentage;
                classStats[studentClass].students[a.studentId] = true;
            }
        }
        var h = '<div class="chart-section"><h4>&#127979; Class Performance</h4>';
        h += '<table class="history-table"><thead><tr><th>Class</th><th>Students</th><th>Attempts</th><th>Avg Score</th><th>Performance</th></tr></thead><tbody>';
        var keys = Object.keys(classStats).sort(function(a, b) { return (classStats[b].sum / (classStats[b].total || 1)) - (classStats[a].sum / (classStats[a].total || 1)); });
        for (var i = 0; i < keys.length; i++) {
            var s = classStats[keys[i]];
            var avg = s.total > 0 ? s.sum / s.total : 0;
            var color = avg >= 70 ? 'var(--success)' : avg >= 50 ? 'var(--accent)' : 'var(--error)';
            var barWidth = avg;
            var barColor = avg >= 70 ? '#22c55e' : avg >= 50 ? '#f59e0b' : '#ef4444';
            h += '<tr><td><strong>' + s.name + '</strong></td><td>' + Object.keys(s.students).length + '</td><td>' + s.total + '</td><td style="color:' + color + ';font-weight:700;">' + avg.toFixed(0) + '%</td>';
            h += '<td><div style="display:flex;align-items:center;gap:8px;"><div style="flex:1;height:8px;background:var(--bg-tertiary,#e2e8f0);border-radius:4px;overflow:hidden;"><div style="width:' + barWidth + '%;height:100%;background:' + barColor + ';border-radius:4px;"></div></div><span style="font-size:12px;font-weight:600;">' + avg.toFixed(0) + '%</span></div></td></tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderSubjectOverview() {
        if (allAttempts.length === 0) return '';
        var subStats = {};
        for (var i = 0; i < allAttempts.length; i++) {
            var sub = allAttempts[i].subject || "General";
            if (!subStats[sub]) subStats[sub] = { total: 0, sum: 0, students: {} };
            subStats[sub].total++;
            subStats[sub].sum += allAttempts[i].percentage;
            subStats[sub].students[allAttempts[i].studentId] = true;
        }
        var h = '<div class="chart-section"><h4>&#128218; Subject Overview</h4>';
        h += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">';
        var subColors = { "Computer Science": "#4f46e5", "Physics": "#f59e0b", "Chemistry": "#10b981", "Biology": "#22c55e", "Mathematics": "#8b5cf6" };
        var keys = Object.keys(subStats).sort(function(a, b) { return (subStats[b].sum / subStats[b].total) - (subStats[a].sum / subStats[a].total); });
        for (var i = 0; i < keys.length; i++) {
            var s = subStats[keys[i]];
            var avg = s.sum / s.total;
            var color = subColors[keys[i]] || '#6366f1';
            var perfColor = avg >= 70 ? '#22c55e' : avg >= 50 ? '#f59e0b' : '#ef4444';
            h += '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:12px;padding:16px;text-align:center;">';
            h += '<div style="font-size:24px;font-weight:700;color:' + color + ';">' + avg.toFixed(0) + '%</div>';
            h += '<div style="font-size:14px;font-weight:600;margin:4px 0;">' + keys[i] + '</div>';
            h += '<div style="font-size:12px;color:var(--text-muted);">' + s.total + ' attempts &bull; ' + Object.keys(s.students).length + ' students</div>';
            h += '<div style="height:4px;background:var(--bg-tertiary,#e2e8f0);border-radius:2px;margin-top:8px;overflow:hidden;"><div style="width:' + avg + '%;height:100%;background:' + perfColor + ';border-radius:2px;"></div></div>';
            h += '</div>';
        }
        h += '</div></div>';
        return h;
    }

    function renderTeacherDeepAnalytics(attempts) {
        if (!attempts) attempts = [];
        var practiceModes = ["practice", "weak", "random", "quick"];
        var assessmentModes = ["test", "assignment", "chapter", "fullbook"];
        var practiceAttempts = [];
        var assessmentAttempts = [];
        for (var i = 0; i < attempts.length; i++) {
            var m = attempts[i].mode || "practice";
            var isAssessment = false;
            for (var j = 0; j < assessmentModes.length; j++) { if (m === assessmentModes[j]) { isAssessment = true; break; } }
            if (isAssessment) assessmentAttempts.push(attempts[i]);
            else practiceAttempts.push(attempts[i]);
        }
        var h = '';
        h += '<div class="analytics-filter-bar">';
        h += '<button class="analytics-filter-btn active" onclick="filterDeepAnalytics(\'all\', this)">All (' + attempts.length + ')</button>';
        h += '<button class="analytics-filter-btn" onclick="filterDeepAnalytics(\'practice\', this)">Practice (' + practiceAttempts.length + ')</button>';
        h += '<button class="analytics-filter-btn" onclick="filterDeepAnalytics(\'assessment\', this)">Assessment (' + assessmentAttempts.length + ')</button>';
        h += '</div>';
        h += '<div class="analytics-sections" id="analyticsAll">';
        try { h += renderActionableInsights(attempts); } catch(e) {}
        try { h += renderAtRiskStudents(attempts); } catch(e) {}
        try { h += renderScoreTrends(attempts); } catch(e) {}
        try { h += renderTopicAnalysisFromAttempts(attempts); } catch(e) {}
        try { h += renderQuestionAccuracyFromAttempts(attempts); } catch(e) {}
        try { h += renderProgressFromAttempts(attempts); } catch(e) {}
        try { h += renderDifficultyFromAttempts(attempts); } catch(e) {}
        try { h += renderAdvancedQuestionAnalytics(attempts); } catch(e) {}
        h += '</div>';
        h += '<div class="analytics-sections" id="analyticsPractice" style="display:none;">';
        try { h += renderActionableInsights(practiceAttempts); } catch(e) {}
        try { h += renderAtRiskStudents(practiceAttempts); } catch(e) {}
        try { h += renderScoreTrends(practiceAttempts); } catch(e) {}
        try { h += renderTopicAnalysisFromAttempts(practiceAttempts); } catch(e) {}
        try { h += renderQuestionAccuracyFromAttempts(practiceAttempts); } catch(e) {}
        try { h += renderProgressFromAttempts(practiceAttempts); } catch(e) {}
        try { h += renderDifficultyFromAttempts(practiceAttempts); } catch(e) {}
        try { h += renderAdvancedQuestionAnalytics(practiceAttempts); } catch(e) {}
        h += '</div>';
        h += '<div class="analytics-sections" id="analyticsAssessment" style="display:none;">';
        try { h += renderActionableInsights(assessmentAttempts); } catch(e) {}
        try { h += renderAtRiskStudents(assessmentAttempts); } catch(e) {}
        try { h += renderScoreTrends(assessmentAttempts); } catch(e) {}
        try { h += renderTopicAnalysisFromAttempts(assessmentAttempts); } catch(e) {}
        try { h += renderQuestionAccuracyFromAttempts(assessmentAttempts); } catch(e) {}
        try { h += renderProgressFromAttempts(assessmentAttempts); } catch(e) {}
        try { h += renderDifficultyFromAttempts(assessmentAttempts); } catch(e) {}
        try { h += renderAdvancedQuestionAnalytics(assessmentAttempts); } catch(e) {}
        h += '</div>';
        return h;
    }

    function filterDeepAnalytics(filter, btn) {
        var sections = ["analyticsAll", "analyticsPractice", "analyticsAssessment"];
        for (var i = 0; i < sections.length; i++) {
            var el = document.getElementById(sections[i]);
            if (el) el.style.display = "none";
        }
        var targetId = filter === "practice" ? "analyticsPractice" : filter === "assessment" ? "analyticsAssessment" : "analyticsAll";
        var target = document.getElementById(targetId);
        if (target) target.style.display = "block";
        var btns = document.querySelectorAll(".analytics-filter-btn");
        for (var i = 0; i < btns.length; i++) btns[i].classList.remove("active");
        if (btn) btn.classList.add("active");
    }

    function showStudentDrillDown(studentId) {
        var panel = document.getElementById("studentDrillDownPanel");
        if (!panel) return;
        var studentAttempts = [];
        for (var i = 0; i < allAttempts.length; i++) {
            if (allAttempts[i].studentId === studentId) studentAttempts.push(allAttempts[i]);
        }
        if (studentAttempts.length === 0) { panel.innerHTML = '<div class="chart-section" style="margin-top:12px;"><p style="color:var(--text-muted);">No attempts found for this student.</p></div>'; return; }
        var studentName = getStudentName(studentId);
        var studentClass = "";
        for (var i = 0; i < studentAccounts.length; i++) {
            if (studentAccounts[i].id === studentId) { studentClass = studentAccounts[i].classId || ""; break; }
        }
        var className = "";
        if (studentClass) { for (var i = 0; i < classes.length; i++) { if (classes[i].id === studentClass) { className = classes[i].name; break; } } }
        var totalAttempts = studentAttempts.length;
        var sum = 0; var best = 0; var totalTime = 0;
        for (var i = 0; i < studentAttempts.length; i++) {
            sum += studentAttempts[i].percentage;
            if (studentAttempts[i].percentage > best) best = studentAttempts[i].percentage;
            totalTime += studentAttempts[i].timeSpent || 0;
        }
        var avg = sum / totalAttempts;
        var avgTime = totalTime / totalAttempts;
        var topicStats = {};
        for (var i = 0; i < studentAttempts.length; i++) {
            var a = studentAttempts[i];
            if (!a.topicPerformance) continue;
            for (var topic in a.topicPerformance) {
                var tp = a.topicPerformance[topic];
                if (!topicStats[topic]) topicStats[topic] = { correct: 0, total: 0 };
                topicStats[topic].correct += tp.correct;
                topicStats[topic].total += tp.total;
            }
        }
        var topics = [];
        for (var t in topicStats) {
            var s = topicStats[t];
            topics.push({ name: t, correct: s.correct, total: s.total, pct: s.total > 0 ? (s.correct / s.total * 100) : 0 });
        }
        topics.sort(function(a, b) { return a.pct - b.pct; });
        var diffStats = { easy: { correct: 0, total: 0 }, medium: { correct: 0, total: 0 }, hard: { correct: 0, total: 0 } };
        for (var i = 0; i < studentAttempts.length; i++) {
            var a = studentAttempts[i];
            if (!a.questions) continue;
            for (var j = 0; j < a.questions.length; j++) {
                var q = a.questions[j];
                var diff = q.difficulty || "medium";
                if (!diffStats[diff]) diffStats[diff] = { correct: 0, total: 0 };
                diffStats[diff].total++;
                if (q.correct) diffStats[diff].correct++;
            }
        }
        var modeStats = {};
        for (var i = 0; i < studentAttempts.length; i++) {
            var m = studentAttempts[i].mode || "practice";
            if (!modeStats[m]) modeStats[m] = { count: 0, sum: 0 };
            modeStats[m].count++;
            modeStats[m].sum += studentAttempts[i].percentage;
        }
        var recentAttempts = studentAttempts.slice(-10).reverse();
        var h = '<div class="chart-section student-drilldown" style="margin-top:12px;border-left:4px solid var(--primary);">';
        h += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">';
        h += '<h4>&#128100; ' + studentName + (className ? ' — ' + className : '') + '</h4>';
        h += '<button onclick="closeStudentDrillDown()" style="background:none;border:1px solid var(--border);border-radius:6px;padding:4px 12px;cursor:pointer;font-size:12px;">Close</button>';
        h += '</div>';
        h += '<div class="overview-cards" style="margin-bottom:16px;">';
        h += '<div class="overview-card quizzes"><div class="card-icon">&#128221;</div><div class="card-value">' + totalAttempts + '</div><div class="card-label">Attempts</div></div>';
        h += '<div class="overview-card average"><div class="card-icon">&#128200;</div><div class="card-value">' + avg.toFixed(0) + '%</div><div class="card-label">Average</div></div>';
        h += '<div class="overview-card students"><div class="card-icon">&#127942;</div><div class="card-value">' + best + '%</div><div class="card-label">Best</div></div>';
        var avgMin = Math.floor(avgTime / 60);
        var avgSec = Math.floor(avgTime % 60);
        h += '<div class="overview-card questions"><div class="card-icon">&#9201;</div><div class="card-value">' + avgMin + 'm ' + avgSec + 's</div><div class="card-label">Avg Time</div></div>';
        h += '</div>';
        if (topics.length > 0) {
            h += '<div style="margin-bottom:16px;"><h4 style="font-size:14px;margin-bottom:8px;">&#128270; Topic Performance</h4>';
            h += '<div class="bar-graph">';
            for (var i = 0; i < topics.length; i++) {
                var t = topics[i];
                var color = t.pct >= 70 ? 'var(--success)' : t.pct >= 50 ? 'var(--accent)' : 'var(--error)';
                var label = t.name.length > 30 ? t.name.substring(0, 30) + '...' : t.name;
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label" title="' + t.name + '">' + label + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + t.pct + '%;background:' + color + ';"><span class="bar-graph-value">' + t.pct.toFixed(0) + '% (' + t.correct + '/' + t.total + ')</span></div></div>';
                h += '</div>';
            }
            h += '</div></div>';
        }
        var diffLabels = { easy: "Easy", medium: "Medium", hard: "Hard" };
        var diffColors = { easy: "#22c55e", medium: "#f59e0b", hard: "#ef4444" };
        var hasDiff = diffStats.easy.total > 0 || diffStats.medium.total > 0 || diffStats.hard.total > 0;
        if (hasDiff) {
            h += '<div style="margin-bottom:16px;"><h4 style="font-size:14px;margin-bottom:8px;">&#127919; Difficulty Breakdown</h4>';
            h += '<table class="history-table"><thead><tr><th>Difficulty</th><th>Questions</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>';
            var diffs = ["easy", "medium", "hard"];
            for (var i = 0; i < diffs.length; i++) {
                var d = diffStats[diffs[i]];
                if (d.total === 0) continue;
                var acc = (d.correct / d.total * 100).toFixed(1);
                h += '<tr><td style="color:' + diffColors[diffs[i]] + ';font-weight:700;">' + diffLabels[diffs[i]] + '</td><td>' + d.total + '</td><td>' + d.correct + '</td><td>' + acc + '%</td></tr>';
            }
            h += '</tbody></table></div>';
        }
        var hasModes = false;
        for (var mk in modeStats) { hasModes = true; break; }
        if (hasModes) {
            h += '<div style="margin-bottom:16px;"><h4 style="font-size:14px;margin-bottom:8px;">&#128202; Mode Breakdown</h4>';
            h += '<div style="display:flex;gap:8px;flex-wrap:wrap;">';
            for (var m in modeStats) {
                var ms = modeStats[m];
                var mAvg = (ms.sum / ms.count).toFixed(0);
                h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 14px;border-radius:8px;font-size:12px;"><strong>' + ms.count + '</strong> ' + (MODE_LABELS[m] || m) + ' <span style="color:var(--text-muted);">(' + mAvg + '% avg)</span></div>';
            }
            h += '</div></div>';
        }
        if (recentAttempts.length > 0) {
            h += '<div><h4 style="font-size:14px;margin-bottom:8px;">&#128197; Recent Attempts</h4>';
            h += '<table class="history-table"><thead><tr><th>Date</th><th>Subject</th><th>Type</th><th>Score</th><th>%</th><th>Time</th></tr></thead><tbody>';
            for (var i = 0; i < recentAttempts.length; i++) {
                var a = recentAttempts[i];
                var dateStr = "?";
                try {
                    var ts = a.timestamp || a.completedAt;
                    if (typeof ts === "string") dateStr = ts.substring(0, 10);
                    else if (ts && ts.toDate) dateStr = ts.toDate().toISOString().substring(0, 10);
                } catch(e) { dateStr = "?"; }
                var mins = Math.floor((a.timeSpent || 0) / 60);
                var secs = Math.floor((a.timeSpent || 0) % 60);
                var color = a.percentage >= 80 ? 'var(--success)' : a.percentage >= 50 ? 'var(--accent)' : 'var(--error)';
                h += '<tr><td>' + dateStr + '</td><td>' + (a.subject || "?") + '</td><td>' + getAttemptTypeLabel(a) + '</td><td>' + a.score + '/' + a.total + '</td><td style="color:' + color + ';font-weight:700;">' + a.percentage + '%</td><td>' + mins + 'm ' + secs + 's</td></tr>';
            }
            h += '</tbody></table></div>';
        }
        h += '</div>';
        panel.innerHTML = h;
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function closeStudentDrillDown() {
        var panel = document.getElementById("studentDrillDownPanel");
        if (panel) panel.innerHTML = "";
    }

    function getStudentName(studentId) {
        if (!studentId) return "Student";
        for (var j = 0; j < studentAccounts.length; j++) {
            if (studentAccounts[j].id === studentId) {
                return studentAccounts[j].name || "Student";
            }
        }
        for (var j = 0; j < classes.length; j++) {
            if (classes[j].students) {
                for (var k = 0; k < classes[j].students.length; k++) {
                    if (classes[j].students[k].id === studentId) {
                        return classes[j].students[k].name || "Student";
                    }
                }
            }
        }
        if (studentId.indexOf("STU-") === 0) {
            return "Student " + studentId.substring(4);
        }
        return "Student";
    }

    function renderStudentRankingsFromAttempts(attempts) {
        if (attempts.length === 0) return '';
        var studentStats = {};
        for (var i = 0; i < attempts.length; i++) {
            var a = attempts[i];
            var sid = a.studentId;
            if (!studentStats[sid]) studentStats[sid] = { sum: 0, best: 0, attempts: 0, modes: {} };
            studentStats[sid].sum += a.percentage;
            studentStats[sid].attempts++;
            if (a.percentage > studentStats[sid].best) studentStats[sid].best = a.percentage;
            var m = a.mode || "practice";
            if (!studentStats[sid].modes[m]) studentStats[sid].modes[m] = 0;
            studentStats[sid].modes[m]++;
        }
        var ranked = [];
        for (var sid in studentStats) {
            var name = getStudentName(sid);
            ranked.push({ id: sid, name: name, avg: studentStats[sid].sum / studentStats[sid].attempts, best: studentStats[sid].best, attempts: studentStats[sid].attempts });
        }
        ranked.sort(function(a, b) { return b.avg - a.avg; });
        var h = '<div class="chart-section"><h4>&#127942; Student Rankings</h4>';
        h += '<p style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Click a student name to view detailed performance</p>';
        h += '<table class="history-table"><thead><tr><th>#</th><th>Student</th><th>Avg %</th><th>Best %</th><th>Attempts</th></tr></thead><tbody>';
        for (var i = 0; i < ranked.length; i++) {
            var r = ranked[i];
            var medal = i === 0 ? '&#129351;' : i === 1 ? '&#129352;' : i === 2 ? '&#129353;' : (i + 1);
            var color = r.avg >= 80 ? 'var(--success)' : r.avg >= 50 ? 'var(--accent)' : 'var(--error)';
            h += '<tr><td>' + medal + '</td><td><a href="#" onclick="showStudentDrillDown(\'' + r.id + '\');return false;" style="color:var(--primary);font-weight:700;text-decoration:none;cursor:pointer;">' + r.name + '</a></td><td style="color:' + color + ';font-weight:700;">' + r.avg.toFixed(0) + '%</td><td>' + r.best + '%</td><td>' + r.attempts + '</td></tr>';
        }
        h += '</tbody></table>';
        h += '<div id="studentDrillDownPanel"></div>';
        h += '</div>';
        return h;
    }

    function renderTopicAnalysisFromAttempts(attempts) {
        if (attempts.length === 0) return '';
        var topics = Analytics.getTopicMastery(attempts);
        if (!topics || topics.length === 0) return '<div class="chart-section"><h4>&#128270; Topic Analysis (Weakest First)</h4><p style="color:var(--text-muted);">No topic data yet.</p></div>';
        topics.sort(function(a, b) { return a.accuracy - b.accuracy; });
        var h = '<div class="chart-section"><h4>&#128270; Topic Analysis (Weakest First)</h4>';
        h += '<div class="bar-graph">';
        for (var i = 0; i < topics.length; i++) {
            var t = topics[i];
            var color = t.accuracy >= 70 ? 'var(--success)' : t.accuracy >= 50 ? 'var(--accent)' : 'var(--error)';
            var label = t.topic.length > 35 ? t.topic.substring(0, 35) + '...' : t.topic;
            h += '<div class="bar-graph-row">';
            h += '<div class="bar-graph-label" title="' + t.topic + '">' + label + '</div>';
            h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + t.accuracy + '%;background:' + color + ';"><span class="bar-graph-value">' + t.accuracy.toFixed(0) + '% (' + t.correctAnswers + '/' + t.totalQuestions + ')</span></div></div>';
            h += '</div>';
        }
        h += '</div></div>';
        return h;
    }

    function renderQuestionAccuracyFromAttempts(attempts) {
        if (attempts.length === 0) return '';
        var qStats = Analytics.getQuestionStatistics(attempts);
        if (!qStats || qStats.length === 0) return '<div class="chart-section"><h4>&#10060; Most Missed Questions</h4><p style="color:var(--text-muted);">Not enough data yet.</p></div>';
        var showQs = [];
        for (var i = 0; i < qStats.length; i++) {
            if (qStats[i].attempts < 2) continue;
            var text = qStats[i].questionId;
            for (var k = 0; k < questions.length; k++) { if (questions[k].id === qStats[i].questionId) { text = (questions[k].text || questions[k].question || qStats[i].questionId).substring(0, 60); break; } }
            showQs.push({ id: qStats[i].questionId, text: text, correct: qStats[i].correct, total: qStats[i].attempts, pct: qStats[i].accuracy });
        }
        showQs.sort(function(a, b) { return a.pct - b.pct; });
        showQs = showQs.slice(0, 10);
        var h = '<div class="chart-section"><h4>&#10060; Most Missed Questions</h4>';
        h += '<table class="history-table"><thead><tr><th>Question</th><th>Correct</th><th>Total</th><th>Accuracy</th></tr></thead><tbody>';
        for (var i = 0; i < showQs.length; i++) {
            var q = showQs[i];
            var color = q.pct >= 70 ? 'var(--success)' : q.pct >= 50 ? 'var(--accent)' : 'var(--error)';
            h += '<tr><td title="' + q.id + '">' + q.text + '...</td><td>' + q.correct + '</td><td>' + q.total + '</td><td style="color:' + color + ';font-weight:700;">' + q.pct.toFixed(0) + '%</td></tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderProgressFromAttempts(attempts) {
        if (attempts.length === 0) return '';
        var dailyStats = {};
        for (var i = 0; i < attempts.length; i++) {
            var a = attempts[i];
            var ts = a.timestamp;
            var date = null;
            try {
                if (ts) {
                    if (typeof ts === "string") date = ts.substring(0, 10);
                    else if (typeof ts === "object" && ts.toDate) date = ts.toDate().toISOString().substring(0, 10);
                    else if (typeof ts === "object" && ts.seconds) date = new Date(ts.seconds * 1000).toISOString().substring(0, 10);
                    else if (typeof ts === "number") date = new Date(ts).toISOString().substring(0, 10);
                }
            } catch(e) { date = null; }
            if (!date) continue;
            if (!dailyStats[date]) dailyStats[date] = { sum: 0, count: 0 };
            dailyStats[date].sum += a.percentage;
            dailyStats[date].count++;
        }
        var days = [];
        for (var d in dailyStats) days.push({ date: d, avg: dailyStats[d].sum / dailyStats[d].count, count: dailyStats[d].count });
        days.sort(function(a, b) { return a.date < b.date ? -1 : 1; });
        var h = '<div class="chart-section"><h4>&#128197; Progress Over Time</h4>';
        if (days.length === 0) { h += '<p style="color:var(--text-muted);">No data yet.</p>'; }
        else {
            var showDays = days.slice(-14);
            h += '<div class="bar-graph">';
            for (var i = 0; i < showDays.length; i++) {
                var d = showDays[i];
                var color = d.avg >= 70 ? 'var(--success)' : d.avg >= 50 ? 'var(--accent)' : 'var(--error)';
                h += '<div class="bar-graph-row">';
                h += '<div class="bar-graph-label">' + d.date.substring(5) + '</div>';
                h += '<div class="bar-graph-track"><div class="bar-graph-fill" style="width:' + d.avg + '%;background:' + color + ';"><span class="bar-graph-value">' + d.avg.toFixed(0) + '% (' + d.count + ')</span></div></div>';
                h += '</div>';
            }
            h += '</div>';
        }
        h += '</div>';
        return h;
    }

    function renderDifficultyFromAttempts(attempts) {
        if (attempts.length === 0) return '';
        var diffStats = Analytics.getDifficultyPerformance(attempts);
        if (!diffStats || diffStats.length === 0) return '';
        var h = '<div class="chart-section"><h4>&#127919; Difficulty Analysis</h4>';
        h += '<table class="history-table"><thead><tr><th>Difficulty</th><th>Total Qs</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>';
        var diffColors = { easy: '#22c55e', medium: '#f59e0b', difficult: '#ef4444', hard: '#ef4444', unspecified: '#9ca3af' };
        var diffLabels = { easy: 'Easy', medium: 'Medium', difficult: 'Hard', hard: 'Hard', unspecified: 'Unspecified' };
        for (var i = 0; i < diffStats.length; i++) {
            var d = diffStats[i];
            if (d.attempts === 0) continue;
            var color = d.accuracy >= 70 ? 'var(--success)' : d.accuracy >= 50 ? 'var(--accent)' : 'var(--error)';
            var diffKey = d.difficulty || "unspecified";
            var diffColor = diffColors[diffKey] || '#9ca3af';
            var diffLabel = diffLabels[diffKey] || diffKey;
            h += '<tr><td><span style="color:' + diffColor + ';font-weight:700;">' + diffLabel + '</span></td><td>' + d.attempts + '</td><td>' + d.correct + '</td><td style="color:' + color + ';font-weight:700;">' + d.accuracy.toFixed(1) + '%</td></tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderAdvancedQuestionAnalytics(attempts) {
        if (!attempts || attempts.length === 0) return '';
        var data = Analytics.getAdvancedQuestionAnalytics(attempts);
        if (!data || data.length === 0) return '';
        var h = '<div class="chart-section"><h4>&#128269; Advanced Question Analytics</h4>';
        h += '<p style="font-size:0.8rem;color:var(--text-mid);margin-bottom:12px;">Discrimination, observed difficulty, and time-accuracy analysis. Questions with 5+ responses shown.</p>';
        // Summary cards
        var highDisc = 0, lowDisc = 0, misaligned = 0, sufficientCount = 0;
        for (var i = 0; i < data.length; i++) {
            if (data[i].discrimination > 0.3) highDisc++;
            else if (data[i].discrimination < 0) lowDisc++;
            if (data[i].difficultyAlignment === "misaligned") misaligned++;
            if (data[i].sufficientSample) sufficientCount++;
        }
        h += '<div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px;">';
        h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 14px;border-radius:8px;font-size:12px;"><strong>' + highDisc + '</strong> High Discrimination</div>';
        h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 14px;border-radius:8px;font-size:12px;"><strong>' + lowDisc + '</strong> Low Discrimination</div>';
        h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 14px;border-radius:8px;font-size:12px;"><strong>' + misaligned + '</strong> Difficulty Mismatch</div>';
        h += '<div style="background:var(--bg-tertiary,#e2e8f0);padding:8px 14px;border-radius:8px;font-size:12px;"><strong>' + sufficientCount + '</strong> Sufficient Data</div>';
        h += '</div>';
        // Table: show questions with sufficient sample, sorted by discrimination
        var showQs = [];
        for (var i = 0; i < data.length; i++) {
            if (data[i].sufficientSample) showQs.push(data[i]);
        }
        if (showQs.length === 0) {
            h += '<p style="color:var(--text-mid);">No questions with sufficient data (5+ responses) for advanced analysis.</p></div>';
            return h;
        }
        h += '<table class="history-table"><thead><tr><th>Question</th><th>Accuracy</th><th>Discrimination</th><th>Observed Diff.</th><th>Meta Diff.</th><th>Avg Time</th></tr></thead><tbody>';
        for (var i = 0; i < showQs.length; i++) {
            var q = showQs[i];
            var shortId = q.questionId.length > 18 ? q.questionId.substring(0, 15) + '...' : q.questionId;
            var accColor = q.accuracy >= 70 ? 'var(--success)' : q.accuracy >= 50 ? 'var(--accent)' : 'var(--error)';
            var discColor = q.discrimination > 0.3 ? 'var(--success)' : q.discrimination > 0 ? 'var(--accent)' : 'var(--error)';
            var discLabel = q.discrimination > 0.3 ? 'Good' : q.discrimination > 0 ? 'Fair' : 'Low';
            var alignColor = q.difficultyAlignment === 'aligned' ? 'var(--success)' : 'var(--error)';
            var alignLabel = q.difficultyAlignment === 'aligned' ? 'Yes' : 'No';
            var diffColors = { easy: '#22c55e', medium: '#f59e0b', hard: '#ef4444' };
            var metaDiff = q.difficulty || 'N/A';
            var obsDiff = q.observedDifficulty;
            var metaColor = diffColors[metaDiff] || '#9ca3af';
            var obsColor = diffColors[obsDiff] || '#9ca3af';
            var avgTime = q.averageTimeUsed > 0 ? Math.round(q.averageTimeUsed) + 's' : 'N/A';
            h += '<tr class="question-row" data-question-id="' + q.questionId + '">';
            h += '<td style="font-weight:600;font-size:0.85rem;" title="' + q.questionId + '">' + shortId + '</td>';
            h += '<td style="color:' + accColor + ';font-weight:700;">' + q.accuracy + '%</td>';
            h += '<td style="color:' + discColor + ';font-weight:700;">' + q.discrimination.toFixed(2) + ' <span style="font-size:0.75rem;">(' + discLabel + ')</span></td>';
            h += '<td style="color:' + obsColor + ';font-weight:600;">' + obsDiff.charAt(0).toUpperCase() + obsDiff.slice(1) + '</td>';
            h += '<td style="color:' + metaColor + ';font-weight:600;">' + metaDiff.charAt(0).toUpperCase() + metaDiff.slice(1) + ' <span style="color:' + alignColor + ';font-size:0.75rem;">' + alignLabel + '</span></td>';
            h += '<td>' + avgTime + '</td>';
            h += '</tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderAtRiskStudents(attempts) {
        if (attempts.length === 0) return '';
        var atRiskData = Analytics.getAtRiskStudents(attempts);
        if (!atRiskData || atRiskData.length === 0) return '<div class="chart-section"><h4>&#9888;&#65039; At-Risk Students</h4><p style="color:var(--success);font-weight:600;">&#9989; No at-risk students detected. Great job!</p></div>';
        var now = Date.now();
        var h = '<div class="chart-section"><h4>&#9888;&#65039; At-Risk Students (' + atRiskData.length + ')</h4>';
        h += '<div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.2);border-radius:8px;padding:12px;margin-bottom:12px;font-size:13px;color:#ef4444;">These students need immediate attention. Consider reaching out or assigning extra practice.</div>';
        h += '<table class="history-table"><thead><tr><th>Student</th><th>Risk</th><th>Reasons</th></tr></thead><tbody>';
        for (var i = 0; i < atRiskData.length; i++) {
            var s = atRiskData[i];
            var name = getStudentName(s.studentId);
            var riskColor = s.riskLevel === 'high' ? '#ef4444' : s.riskLevel === 'medium' ? '#f59e0b' : '#22c55e';
            var alertBadges = '';
            var reasons = s.reasons || [];
            for (var j = 0; j < reasons.length; j++) {
                alertBadges += '<span style="display:inline-block;background:rgba(239,68,68,0.15);color:#ef4444;font-size:11px;padding:2px 6px;border-radius:4px;margin:1px;">' + reasons[j] + '</span> ';
            }
            h += '<tr><td style="font-weight:600;">' + name + '</td><td><span style="display:inline-block;background:' + riskColor + '20;color:' + riskColor + ';padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;">' + s.riskLevel + '</span></td><td>' + alertBadges + '</td></tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderActionableInsights(attempts) {
        if (attempts.length === 0) return '';
        var atRisk = Analytics.getAtRiskStudents(attempts);
        var topics = Analytics.getTopicMastery(attempts);
        var trend = Analytics.getTrendDirection(attempts);
        var overview = Analytics.getClassOverview(attempts);
        var insights = Analytics.getTeacherInsights(atRisk, topics, trend, overview);
        if (!insights || insights.length === 0) return '';
        var iconMap = { needs_support: '&#9888;&#65039;', weak_topic: '&#128218;', declining: '&#128316;', strong_topic: '&#127942;', improving: '&#128316;' };
        var colorMap = { needs_support: '#ef4444', weak_topic: '#f59e0b', declining: '#ef4444', strong_topic: '#22c55e', improving: '#22c55e' };
        var h = '<div class="chart-section"><h4>&#128161; Insights &amp; Recommendations</h4>';
        h += '<div style="display:flex;flex-direction:column;gap:8px;">';
        for (var i = 0; i < insights.length; i++) {
            var ins = insights[i];
            var icon = iconMap[ins.category] || '&#128161;';
            var color = colorMap[ins.category] || '#3b82f6';
            h += '<div style="display:flex;align-items:flex-start;gap:10px;background:rgba(59,130,246,0.06);border-radius:8px;padding:10px 14px;">';
            h += '<span style="font-size:18px;flex-shrink:0;">' + icon + '</span>';
            h += '<span style="color:' + color + ';font-weight:500;font-size:14px;">' + ins.message + '</span>';
            h += '</div>';
        }
        h += '</div></div>';
        return h;
    }

    function renderStudentEngagement(attempts) {
        if (attempts.length === 0) return '';
        var now = Date.now();
        var dayMs = 24 * 60 * 60 * 1000;
        var studentData = {};
        for (var i = 0; i < attempts.length; i++) {
            var a = attempts[i];
            var sid = a.studentId;
            var ts = a.timestamp ? new Date(a.timestamp).getTime() : 0;
            if (!studentData[sid]) studentData[sid] = { name: getStudentName(sid), dates: [], count: 0 };
            studentData[sid].count++;
            if (ts > 0) studentData[sid].dates.push(ts);
        }
        var rows = [];
        for (var sid in studentData) {
            var d = studentData[sid];
            d.dates.sort(function(a, b) { return b - a; });
            var lastActive = d.dates.length > 0 ? d.dates[0] : 0;
            var daysSince = lastActive > 0 ? Math.floor((now - lastActive) / dayMs) : 999;
            var activeDays = {};
            for (var j = 0; j < d.dates.length; j++) {
                var dayKey = new Date(d.dates[j]).toDateString();
                activeDays[dayKey] = true;
            }
            var uniqueDays = Object.keys(activeDays).length;
            var streak = 0;
            if (d.dates.length > 0) {
                var checkDate = new Date(now);
                for (var s = 0; s < 30; s++) {
                    var key = checkDate.toDateString();
                    if (activeDays[key]) { streak++; checkDate = new Date(checkDate.getTime() - dayMs); }
                    else break;
                }
            }
            var status = 'inactive';
            var statusColor = '#ef4444';
            var statusLabel = 'Inactive';
            if (daysSince <= 1) { status = 'active'; statusColor = '#22c55e'; statusLabel = 'Active'; }
            else if (daysSince <= 3) { status = 'recent'; statusColor = '#f59e0b'; statusLabel = 'Recent'; }
            rows.push({ name: d.name, count: d.count, uniqueDays: uniqueDays, streak: streak, lastActive: daysSince, statusColor: statusColor, statusLabel: statusLabel });
        }
        rows.sort(function(a, b) { return a.lastActive - b.lastActive; });
        var h = '<div class="chart-section"><h4>&#128200; Student Engagement</h4>';
        h += '<table class="history-table"><thead><tr><th>Student</th><th>Quizzes</th><th>Active Days</th><th>Streak</th><th>Last Active</th><th>Status</th></tr></thead><tbody>';
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var lastStr = r.lastActive === 0 ? 'Never' : r.lastActive === 0 ? 'Today' : r.lastActive + 'd ago';
            if (r.lastActive === 0) lastStr = 'Today';
            else if (r.lastActive === 1) lastStr = 'Yesterday';
            h += '<tr><td style="font-weight:600;">' + r.name + '</td><td>' + r.count + '</td><td>' + r.uniqueDays + '</td><td>' + (r.streak > 0 ? r.streak + 'd' : '-') + '</td><td>' + lastStr + '</td>';
            h += '<td><span style="display:inline-block;background:' + r.statusColor + '20;color:' + r.statusColor + ';padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;">' + r.statusLabel + '</span></td></tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function renderScoreTrends(attempts) {
        if (attempts.length === 0) return '';
        var studentScores = {};
        for (var i = 0; i < attempts.length; i++) {
            var a = attempts[i];
            var sid = a.studentId;
            if (!studentScores[sid]) studentScores[sid] = { name: getStudentName(sid), scores: [] };
            studentScores[sid].scores.push(a.percentage);
        }
        var trends = [];
        for (var sid in studentScores) {
            var d = studentScores[sid];
            if (d.scores.length < 2) continue;
            var direction = Analytics.getTrendDirection(d.scores.map(function(s, i) { return { percentage: s, timestamp: "2024-01-" + (i + 1).toString().padStart(2, '0') }; }));
            var mid = Math.floor(d.scores.length / 2);
            var firstHalf = d.scores.slice(0, mid);
            var secondHalf = d.scores.slice(mid);
            var firstAvg = firstHalf.reduce(function(s, v) { return s + v; }, 0) / firstHalf.length;
            var secondAvg = secondHalf.reduce(function(s, v) { return s + v; }, 0) / secondHalf.length;
            var diff = secondAvg - firstAvg;
            var trendIcon = '&#8594;';
            var trendColor = '#3b82f6';
            if (direction === 'improving') { trendIcon = '&#128316;'; trendColor = '#22c55e'; }
            else if (direction === 'declining') { trendIcon = '&#128317;'; trendColor = '#ef4444'; }
            trends.push({ name: d.name, firstAvg: firstAvg.toFixed(0), secondAvg: secondAvg.toFixed(0), diff: diff.toFixed(0), trend: direction, trendIcon: trendIcon, trendColor: trendColor, count: d.scores.length });
        }
        if (trends.length === 0) return '';
        var improving = trends.filter(function(t) { return t.trend === 'improving'; }).length;
        var declining = trends.filter(function(t) { return t.trend === 'declining'; }).length;
        var stable = trends.filter(function(t) { return t.trend === 'stable'; }).length;
        var h = '<div class="chart-section"><h4>&#128200; Score Trends</h4>';
        h += '<div style="display:flex;gap:12px;margin-bottom:12px;flex-wrap:wrap;">';
        h += '<span style="background:rgba(34,197,94,0.12);color:#22c55e;padding:4px 10px;border-radius:6px;font-size:13px;font-weight:600;">&#128316; Improving: ' + improving + '</span>';
        h += '<span style="background:rgba(239,68,68,0.12);color:#ef4444;padding:4px 10px;border-radius:6px;font-size:13px;font-weight:600;">&#128317; Declining: ' + declining + '</span>';
        h += '<span style="background:rgba(59,130,246,0.12);color:#3b82f6;padding:4px 10px;border-radius:6px;font-size:13px;font-weight:600;">&#8594; Stable: ' + stable + '</span>';
        h += '</div>';
        trends.sort(function(a, b) { return a.diff - b.diff; });
        h += '<table class="history-table"><thead><tr><th>Student</th><th>Early Avg</th><th>Recent Avg</th><th>Change</th><th>Trend</th></tr></thead><tbody>';
        for (var i = 0; i < trends.length; i++) {
            var t = trends[i];
            var changeSign = t.diff > 0 ? '+' : '';
            h += '<tr><td style="font-weight:600;">' + t.name + '</td><td>' + t.firstAvg + '%</td><td>' + t.secondAvg + '%</td>';
            h += '<td style="color:' + t.trendColor + ';font-weight:700;">' + changeSign + t.diff + '%</td>';
            h += '<td><span style="font-size:16px;">' + t.trendIcon + '</span></td></tr>';
        }
        h += '</tbody></table></div>';
        return h;
    }

    function showExcelImportModal() {
        $("excelForm").reset();
        $("importResult").style.display = "none";
        $("importPreview").style.display = "none";
        $("excelModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function importExcel(e) {
        e.preventDefault();
        var file = $("excelFile").files[0];
        if (!file) return;
        if (typeof XLSX === "undefined") { alert("SheetJS library not loaded. Please refresh the page."); return; }
        var reader = new FileReader();
        reader.onload = function(ev) {
            var data = new Uint8Array(ev.target.result);
            var workbook = XLSX.read(data, { type: "array" });
            var sheetName = workbook.SheetNames[0];
            var sheet = workbook.Sheets[sheetName];
            var rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
            if (rows.length === 0) { alert("File is empty or has no data rows."); return; }
            pendingImportData = [];
            var errors = [];
            var valid = 0;
            for (var i = 0; i < rows.length; i++) {
                var r = rows[i];
                var row = i + 2;
                var id = (r.id || "").toString().trim();
                var question = (r.question || r.text || "").toString().trim();
                var answer = (r.answer || "").toString().trim();
                if (!id) { errors.push("Row " + row + ": Missing ID"); continue; }
                if (!question) { errors.push("Row " + row + ": Missing question text"); continue; }
                if (!answer) { errors.push("Row " + row + ": Missing answer"); continue; }
                var dup = false;
                for (var j = 0; j < questions.length; j++) { if (questions[j].id === id) { dup = true; break; } }
                if (dup) { errors.push("Row " + row + ": Duplicate ID '" + id + "'"); continue; }
                var optA = (r.optionA || r.option_a || r.A || "").toString().trim();
                var optB = (r.optionB || r.option_b || r.B || "").toString().trim();
                var optC = (r.optionC || r.option_c || r.C || "").toString().trim();
                var optD = (r.optionD || r.option_d || r.D || "").toString().trim();
                var qObj = {
                    id: id, chapter: parseInt(r.chapter) || 1, topic: (r.topic || "General").toString().trim(),
                    type: (r.type || "mcq").toString().trim().toLowerCase(),
                    mode: (r.mode || "straight").toString().trim().toLowerCase(),
                    difficulty: (r.difficulty || "medium").toString().trim().toLowerCase(),
                    question: question, options: [optA, optB, optC, optD],
                    answer: answer.toUpperCase(), explanation: (r.explanation || "").toString().trim(),
                    bloom: (r.bloom || "Remembering").toString().trim(),
                    source: (r.source || "Excel Import").toString().trim(),
                    subject: (r.subject || "Computer Science").toString().trim(),
                    grade: parseInt(r.grade) || 9
                };
                pendingImportData.push(qObj);
                valid++;
            }
            $("importPreview").style.display = "block";
            $("importResult").style.display = "none";
            var html = '<table class="history-table"><thead><tr><th>ID</th><th>Topic</th><th>Q (first 50 chars)</th><th>Answer</th><th>Difficulty</th></tr></thead><tbody>';
            var show = Math.min(5, pendingImportData.length);
            for (var i = 0; i < show; i++) {
                var q = pendingImportData[i];
                html += '<tr><td>' + q.id + '</td><td>' + q.topic + '</td><td>' + q.question.substring(0, 50) + '...</td><td>' + q.answer + '</td><td>' + q.difficulty + '</td></tr>';
            }
            html += '</tbody></table>';
            $("importPreviewTable").innerHTML = html;
            var statsHtml = '<p style="color:var(--success);">Valid questions: <strong>' + valid + '</strong></p>';
            if (errors.length > 0) {
                statsHtml += '<p style="color:var(--error);">Errors: <strong>' + errors.length + '</strong></p><div style="max-height:100px;overflow-y:auto;font-size:12px;color:#666;">';
                for (var i = 0; i < Math.min(10, errors.length); i++) statsHtml += '<p>' + errors[i] + '</p>';
                if (errors.length > 10) statsHtml += '<p>...and ' + (errors.length - 10) + ' more</p>';
                statsHtml += '</div>';
            }
            $("importStats").innerHTML = statsHtml;
        };
        reader.readAsArrayBuffer(file);
    }

    function confirmImport() {
        if (pendingImportData.length === 0) return;
        for (var i = 0; i < pendingImportData.length; i++) {
            if (!qbWriteAllowed(pendingImportData[i].subject)) {
                alert("This file contains questions from subjects you do not teach (first mismatch: \"" +
                      pendingImportData[i].subject + "\"). You can only import questions for your own subjects.");
                return;
            }
        }
        for (var i = 0; i < pendingImportData.length; i++) {
            questions.push(pendingImportData[i]);
        }
        saveAll();
        for (var j = 0; j < pendingImportData.length; j++) pushQuestionToFirestore(pendingImportData[j]);
        pendingImportData = [];
        $("importResult").style.display = "block";
        $("importPreview").style.display = "none";
        $("importResult").innerHTML = '<p style="color:var(--success);font-size:16px;">&#9989; Successfully imported questions into the question bank!</p>';
        renderQuestions();
    }

    function showStudentExcelModal() {
        $("studentExcelFile").value = "";
        $("studentExcelPreview").innerHTML = "";
        $("studentExcelConfirmBtn").style.display = "none";
        $("studentExcelModal").classList.add("active");
        $("modalOverlay").classList.add("active");
    }

    function previewStudentExcel(e) {
        var file = e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function(ev) {
            try {
                var wb = XLSX.read(ev.target.result, { type: "binary" });
                var ws = wb.Sheets[wb.SheetNames[0]];
                var data = XLSX.utils.sheet_to_json(ws, { header: 1 });
                if (data.length < 2) { alert("Excel file is empty or has no data rows."); return; }
                var headers = data[0].map(function(h) { return String(h).trim().toLowerCase(); });
                var nameIdx = headers.indexOf("name");
                var fatherIdx = headers.indexOf("father name");
                var classIdx = headers.indexOf("class");
                var rollIdx = headers.indexOf("roll no");
                if (nameIdx === -1 || fatherIdx === -1 || classIdx === -1 || rollIdx === -1) {
                    alert("Excel must have columns: Name, Father Name, Class, Roll No");
                    return;
                }
                pendingStudentExcelData = [];
                var errors = [];
                var existingIds = {};
                for (var i = 0; i < studentAccounts.length; i++) existingIds[studentAccounts[i].id] = true;
                for (var i = 1; i < data.length; i++) {
                    var row = data[i];
                    if (!row || !row[nameIdx]) continue;
                    var sname = String(row[nameIdx]).trim();
                    var sfather = String(row[fatherIdx]).trim();
                    var sclass = String(row[classIdx]).trim();
                    var sroll = parseInt(row[rollIdx]);
                    if (!sname || !sfather || !sclass || !sroll) { errors.push("Row " + (i + 1) + ": Missing data."); continue; }
                    var matchedClass = null;
                    for (var j = 0; j < classes.length; j++) {
                        if (classes[j].name === sclass) { matchedClass = classes[j]; break; }
                    }
                    if (!matchedClass) {
                        var gradeNum = parseInt(sclass) || 9;
                        var sectionChar = sclass.replace(/[0-9]/g, "").toUpperCase() || "A";
                        matchedClass = { id: "CLASS-" + sclass, name: sclass, grade: gradeNum, section: sectionChar, students: [] };
                        classes.push(matchedClass);
                    }
                    var genId = generateStudentId(matchedClass, sroll);
                    if (existingIds[genId]) { errors.push("Row " + (i + 1) + ": ID " + genId + " already exists (skipped)."); continue; }
                    var genPass = generateRandomPassword();
                    pendingStudentExcelData.push({ id: genId, name: sname, fatherName: sfather, classId: matchedClass.id, rollNo: sroll, password: genPass });
                    existingIds[genId] = true;
                }
                var h = '<p><b>' + pendingStudentExcelData.length + '</b> students ready to import.</p>';
                if (errors.length > 0) h += '<p style="color:#e74c3c;">' + errors.join("<br>") + '</p>';
                if (pendingStudentExcelData.length > 0) {
                    h += '<table><thead><tr><th>ID</th><th>Name</th><th>Father Name</th><th>Class</th><th>Roll No</th><th>Password</th></tr></thead><tbody>';
                    for (var i = 0; i < pendingStudentExcelData.length; i++) {
                        var s = pendingStudentExcelData[i];
                        var cn = "N/A";
                        for (var j = 0; j < classes.length; j++) { if (classes[j].id === s.classId) { cn = classes[j].name; break; } }
                        h += '<tr><td>' + s.id + '</td><td>' + s.name + '</td><td>' + s.fatherName + '</td><td>' + cn + '</td><td>' + s.rollNo + '</td><td>' + s.password + '</td></tr>';
                    }
                    h += '</tbody></table>';
                    $("studentExcelConfirmBtn").style.display = "inline-block";
                } else {
                    $("studentExcelConfirmBtn").style.display = "none";
                }
                $("studentExcelPreview").innerHTML = h;
            } catch (ex) { alert("Error reading Excel file: " + ex.message); }
        };
        reader.readAsBinaryString(file);
    }

    function confirmStudentExcelImport() {
        if (pendingStudentExcelData.length === 0) return;
        var count = pendingStudentExcelData.length;
        for (var i = 0; i < pendingStudentExcelData.length; i++) {
            studentAccounts.push(pendingStudentExcelData[i]);
        }
        saveAll();
        for (var j = 0; j < pendingStudentExcelData.length; j++) pushStudentToFirestore(pendingStudentExcelData[j]);
        // Provision the Firebase Auth accounts one at a time so a large
        // import does not burst the sign-up quota; failures are silent and
        // the login-time chain still creates any account this misses.
        var provList = pendingStudentExcelData;
        var provIdx = 0;
        (function provisionNext() {
            if (provIdx >= provList.length) return;
            var s = provList[provIdx++];
            Auth.provisionAccount(s.id.toLowerCase() + "@imsg.edu.pk", s.password + "!Aa1", provisionNext);
        })();
        pendingStudentExcelData = [];
        closeModal();
        refreshStudentLists();
        alert(count + " students imported successfully!");
    }

    function closeModal() {
        var ids = ["questionModal", "classModal", "assignmentModal", "examBuilderModal", "excelModal", "teacherModal", "attendanceModal", "studentModal", "studentExcelModal", "exportCredentialsModal"];
        for (var i = 0; i < ids.length; i++) {
            var el = $(ids[i]);
            if (el) { el.classList.remove("active"); el.scrollTop = 0; }
        }
        var overlay = $("modalOverlay");
        if (overlay) overlay.classList.remove("active");
    }

    // One-time modal behavior: ESC closes the open modal and background
    // scrolling locks while a modal is shown. The observer covers every
    // current and future modal without touching the open() call sites.
    var modalChromeBound = false;
    function bindModalChrome() {
        if (modalChromeBound || typeof MutationObserver === "undefined") return;
        var overlay = $("modalOverlay");
        if (!overlay) return;
        modalChromeBound = true;
        document.addEventListener("keydown", function (e) {
            if ((e.key === "Escape" || e.keyCode === 27) && overlay.classList.contains("active")) closeModal();
        });
        new MutationObserver(function () {
            document.body.classList.toggle("modal-open", overlay.classList.contains("active"));
        }).observe(overlay, { attributes: true, attributeFilter: ["class"] });
    }

    // ---------------------------------------------------------------
    // Hash router — browser back/forward behaves like a real site.
    // Pages: #login | #dashboard | #quiz | #result | #review
    // Tabs:  #dashboard/<tab> (session role decides which tab set).
    // ---------------------------------------------------------------
    var routerTab = "";
    var routerBound = false;

    function pushTabHash(tab) {
        if (typeof history === "undefined" || !tab) return;
        var h = "#dashboard/" + tab;
        if (location.hash === h) return;
        if ((location.hash || "").indexOf("#dashboard") === 0) history.pushState(null, "", h);
        else history.replaceState(null, "", h);
    }

    // Only accept a tab that actually exists on this role's dashboard.
    function pickTab(dashId, tab) {
        if (!tab) return null;
        var dash = $(dashId);
        if (!dash || !dash.querySelectorAll) return null;
        var btns = dash.querySelectorAll(".dashboard-tabs .tab-btn");
        for (var i = 0; i < btns.length; i++) {
            var m = /Tab\('([^']+)'\)/.exec(btns[i].getAttribute("onclick") || "");
            if (m && m[1] === tab) return tab;
        }
        return null;
    }

    function applyRoute(initial) {
        if (typeof location === "undefined") return;
        var parts = (location.hash || "").replace(/^#\/?/, "").split("/");
        var page = parts[0] || "";
        var tab = parts[1] || "";
        var quizEl = $("quiz");
        var quizActive = !!(quizEl && quizEl.style.display !== "none");

        // Leaving a running quiz (Back/Forward) — ask before abandoning.
        if (quizActive && page !== "quiz") {
            if (!initial && typeof window !== "undefined" && window.confirm &&
                !window.confirm("Leave the quiz? Your current attempt will not be saved.")) {
                history.pushState(null, "", "#quiz");
                return;
            }
            if (typeof QuizEngine !== "undefined" && QuizEngine.stopTimer) QuizEngine.stopTimer();
        }

        if (page === "quiz") {
            if (quizActive) return;   // still inside the running quiz
            page = "dashboard";       // stale entry from a finished quiz
        }

        if (page === "login") {
            if (initial && Auth.isLoggedIn()) {
                history.replaceState(null, "", "#dashboard");
                page = "dashboard";
            } else {
                showLogin();
                return;
            }
        }

        if (!Auth.isLoggedIn()) { showLogin(); return; }

        if (page === "result") {
            if ($("result") && $("result").style.display === "block") return;
            if (typeof QuizEngine !== "undefined" && QuizEngine.getQuizQuestions &&
                QuizEngine.getQuizQuestions().length > 0 && QuizEngine.showResult) {
                QuizEngine.showResult(false);
                return;
            }
            page = "dashboard";
        } else if (page === "review") {
            if ($("review") && $("review").style.display === "block") return;
            if (typeof QuizEngine !== "undefined" && QuizEngine.getQuizQuestions &&
                QuizEngine.getQuizQuestions().length > 0 && QuizEngine.showReview) {
                QuizEngine.showReview(false);
                return;
            }
            page = "dashboard";
        }

        if (page !== "dashboard") { page = "dashboard"; tab = ""; }
        routerTab = tab;
        showDashboard();
    }

    function bindRouter() {
        if (routerBound || typeof window === "undefined" || !window.history) return;
        routerBound = true;
        if (!location.hash && Auth.isLoggedIn()) history.replaceState(null, "", "#dashboard");
        window.addEventListener("popstate", function () { applyRoute(false); });
    }

    function renderDashboard() {
        showDashboard();
    }

    function showDashboard() {
        $("loginPage").style.display = "none";
        dashboardsHide();
        $("quiz").style.display = "none";
        $("result").style.display = "none";
        $("review").style.display = "none";
        $("logoutBar").style.display = "flex";
        $("homeBtn").style.display = "inline-block";
        var role = Auth.getRole();
        var user = Auth.getUser();
        loadFromFirestore(function() {
            if (role === "teacher" || role === "classteacher") {
                for (var i = 0; i < teachers.length; i++) {
                    if (teachers[i].id === user.id) {
                        user.classSubjects = teachers[i].classSubjects || user.classSubjects;
                        user.subjects = teachers[i].subjects || user.subjects;
                        user.classes = teachers[i].classes || user.classes;
                        user.classTeacherOf = teachers[i].classTeacherOf || user.classTeacherOf;
                        break;
                    }
                }
            }
            Auth.loginAs(role, user);
            renderDashboard(role, user);
        });
    }

    function renderDashboard(role, user) {
        var t = routerTab;
        routerTab = "";
        if (role === "student") {
            $("studentDashboard").style.display = "block";
            $("studentDisplayName").textContent = user ? user.name : "Student";
            $("loggedUser").textContent = user ? user.name + " (Student)" : "Student";
            showStudentTab(pickTab("studentDashboard", t) || "practice");
        } else if (role === "teacher") {
            $("teacherDashboard").style.display = "block";
            $("teacherDisplayName").textContent = user ? user.name : "Teacher";
            var tSubs = (user && user.subjects && user.subjects.length > 0) ? user.subjects : [];
            if (tSubs.length === 0 && user && user.classSubjects) {
                for (var cid in user.classSubjects) {
                    for (var si = 0; si < user.classSubjects[cid].length; si++) {
                        if (tSubs.indexOf(user.classSubjects[cid][si]) === -1) tSubs.push(user.classSubjects[cid][si]);
                    }
                }
            }
            $("teacherSubjectDisplay").textContent = tSubs.join(", ") || "N/A";
            $("loggedUser").textContent = user ? user.name + " (Teacher)" : "Teacher";
            showTeacherTab(pickTab("teacherDashboard", t) || "classes");
        } else if (role === "classteacher") {
            $("classTeacherDashboard").style.display = "block";
            $("ctDisplayName").textContent = user ? user.name : "Class Teacher";
            $("loggedUser").textContent = user ? user.name + " (Class Teacher)" : "Class Teacher";
            showCTTab(pickTab("classTeacherDashboard", t) || "overview");
        } else if (role === "parent") {
            $("parentDashboard").style.display = "block";
            $("parentDisplayName").textContent = user ? user.name : "Parent";
            $("loggedUser").textContent = user ? user.name + " (Parent)" : "Parent";
            showParentTab(pickTab("parentDashboard", t) || "progress");
        } else if (role === "principal") {
            $("principalDashboard").style.display = "block";
            $("principalDisplayName").textContent = user ? user.name : "Admin";
            $("loggedUser").textContent = user ? user.name + " (Admin)" : "Admin";
            showPrincipalTab(pickTab("principalDashboard", t) || "school");
        }
        // Router-driven renders already sit on a #dashboard* hash — don't push again.
        if ((location.hash || "").indexOf("#dashboard") !== 0) history.pushState({ page: "dashboard" }, "", "#dashboard");
        var syncBtn = $("syncBtn");
        if (syncBtn) syncBtn.style.display = "inline-block";
    }

    function manualRefresh() {
        var role = Auth.getRole();
        lastRefreshTime = 0;
        refreshAllData(function() {
            var freshUser = null;
            try { freshUser = JSON.parse(localStorage.getItem("learningHub_user")); } catch(e) {}
            if (freshUser && freshUser.user) {
                var u = freshUser.user;
                if (role === "teacher" || role === "classteacher") {
                    for (var i = 0; i < teachers.length; i++) {
                        if (teachers[i].id === u.id) {
                            u.classSubjects = teachers[i].classSubjects || u.classSubjects;
                            u.subjects = teachers[i].subjects || u.subjects;
                            u.classes = teachers[i].classes || u.classes;
                            u.classTeacherOf = teachers[i].classTeacherOf || u.classTeacherOf;
                            break;
                        }
                    }
                }
                Auth.loginAs(role, u);
                showDashboard();
            }
        });
    }

    var api = {
        $: $,
        dashboardsHide: dashboardsHide,
        showLogin: showLogin,
        showDashboard: showDashboard,
        manualRefresh: manualRefresh,
        renderDashboard: renderDashboard,
        updateLoginFields: updateLoginFields,
        activateTab: activateTab,
        showStudentTab: showStudentTab,
        renderStudentDashboard: renderStudentDashboard,
        renderStudentAssignments: renderStudentAssignments,
        renderStudentResults: renderStudentResults,
        renderStudentProgress: renderStudentProgress,
        renderSubjects: renderSubjects,
        showSubjectChapters: showSubjectChapters,
        showSubjectList: showSubjectList,
        showChapterQuizOptions: showChapterQuizOptions,
        backToChapters: backToChapters,
        showTopicPicker: showTopicPicker,
        launchTopicPractice: launchTopicPractice,
        launchChapterMode: launchChapterMode,
        balancedSelect: balancedSelect,
        getWeakQuestions: getWeakQuestions,
        showModeDetail: showModeDetail,
        hideModeDetail: hideModeDetail,
        launchQuickPractice: launchQuickPractice,
        launchChapterTest: launchChapterTest,
        launchFullBookTest: launchFullBookTest,
        launchSubjectFullBook: launchSubjectFullBook,
        launchWeakPractice: launchWeakPractice,
        launchRandomQuiz: launchRandomQuiz,
        startQuizUI: startQuizUI,
        launchQuiz: launchQuiz,
        startPractice: startPractice,
        startAssignmentQuiz: startAssignmentQuiz,
        showTeacherTab: showTeacherTab,
        renderTeacherStudents: renderTeacherStudents,
        renderClasses: renderClasses,
        editClass: editClass,
        deleteClass: deleteClass,
        showCreateClassModal: showCreateClassModal,
        saveClass: saveClass,
        renderQuestions: renderQuestions,
        filterQuestions: filterQuestions,
        showAddQuestionModal: showAddQuestionModal,
        editQuestion: editQuestion,
        deleteQuestion: deleteQuestion,
        saveQuestion: saveQuestion,
        renderAssignments: renderAssignments,
        showCreateAssignmentModal: showCreateAssignmentModal,
        updateAssignmentTopics: updateAssignmentTopics,
        updateAssignmentSubjects: updateAssignmentSubjects,
        updateAssignmentAvailableCount: updateAssignmentAvailableCount,
        previewAssignmentQuestions: previewAssignmentQuestions,
        editAssignment: editAssignment,
        deleteAssignment: deleteAssignment,
        saveAssignment: saveAssignment,
        showExamBuilder: showExamBuilder,
        ebSubjectChanged: ebSubjectChanged,
        ebCheck: ebCheck,
        ebGenerate: ebGenerate,
        ebMove: ebMove,
        ebDelete: ebDelete,
        ebUseAsAssignment: ebUseAsAssignment,
        oeInit: oeInit,
        oeSubjectChanged: oeSubjectChanged,
        oeSelectAll: oeSelectAll,
        oeCheck: oeCheck,
        oeGenerate: oeGenerate,
        oeMove: oeMove,
        oeDelete: oeDelete,
        oePrint: oePrint,
        oePrintKey: oePrintKey,
        oePrintOMR: oePrintOMR,
        oeScanSelected: oeScanSelected,
        oeScanRoll: oeScanRoll,
        oeScanVersion: oeScanVersion,
        oeScanAns: oeScanAns,
        oeScanSave: oeScanSave,
        oeSaveAll: oeSaveAll,
        oeScanRemove: oeScanRemove,
        oeScanClear: oeScanClear,
        oeCheckInit: oeCheckInit,
        oeApplyKey: oeApplyKey,
        oeKeyPdfPick: oeKeyPdfPick,
        oeKeyPdfSelected: oeKeyPdfSelected,
        oeKeyFromSaved: oeKeyFromSaved,
        oeMarksChanged: oeMarksChanged,
        oeExportCsv: oeExportCsv,
        oeClearAll: oeClearAll,
        oeZoomOpen: oeZoomOpen,
        oeZoomClose: oeZoomClose,
        oeLoadExam: oeLoadExam,
        oeStamp: oeStamp,
        oePaperCode: oePaperCode,
        oeDeleteExam: oeDeleteExam,
        oeRenderSaved: oeRenderSaved,
        oeApplyExam: oeApplyExam,
        oeState: oeState,
        oeRollForIndex: oeRollForIndex,
        oeSwitchVersion: oeSwitchVersion,
        oeBuildKeyHTML: oeBuildKeyHTML,
        oeBuildPaperHTML: oeBuildPaperHTML,
        oeBuildOMRHTML: oeBuildOMRHTML,
        showAssignmentStatus: showAssignmentStatus,
        hideAssignmentStatus: hideAssignmentStatus,
        loadClassAnalytics: loadClassAnalytics,
        showCTTab: showCTTab,
        renderCTOverview: renderCTOverview,
        renderCTStudents: renderCTStudents,
        renderCTCrossSubject: renderCTCrossSubject,
        renderCTAttendance: renderCTAttendance,
        markAttendance: markAttendance,
        saveAttendance: saveAttendance,
        showParentTab: showParentTab,
        renderParentProgress: renderParentProgress,
        renderParentAssignments: renderParentAssignments,
        renderParentResults: renderParentResults,
        renderParentAttendance: renderParentAttendance,
        showPrincipalTab: showPrincipalTab,
        renderPrincipalSchool: renderPrincipalSchool,
        renderPrincipalClasses: renderPrincipalClasses,
        renderPrincipalTeachers: renderPrincipalTeachers,
        toggleCTClassField: toggleCTClassField,
        addCsPair: addCsPair,
        removeCsPair: removeCsPair,
        showAddTeacherModal: showAddTeacherModal,
        editTeacher: editTeacher,
        deleteTeacher: deleteTeacher,
        exportTeachers: exportTeachers,
        saveTeacher: saveTeacher,
        renderPrincipalStudents: renderPrincipalStudents,
        showStudentPassword: showStudentPassword,
        resetStudentPassword: resetStudentPassword,
        resetTeacherPassword: resetTeacherPassword,
        canResetStudentPassword: canResetStudentPassword,
        canResetTeacherPassword: canResetTeacherPassword,
        exportStudentCredentials: exportStudentCredentials,
        doExportCredentials: doExportCredentials,
        oeCredentialExportRows: oeCredentialExportRows,
        showCreateStudentModal: showCreateStudentModal,
        updateStudentPreview: updateStudentPreview,
        editStudentAccount: editStudentAccount,
        saveStudentAccount: saveStudentAccount,
        deleteStudentAccount: deleteStudentAccount,
        refreshStudentLists: refreshStudentLists,
        renderPrincipalAnalytics: renderPrincipalAnalytics,
        filterDeepAnalytics: filterDeepAnalytics,
        showStudentDrillDown: showStudentDrillDown,
        closeStudentDrillDown: closeStudentDrillDown,
        showExcelImportModal: showExcelImportModal,
        importExcel: importExcel,
        confirmImport: confirmImport,
        showStudentExcelModal: showStudentExcelModal,
        previewStudentExcel: previewStudentExcel,
        confirmStudentExcelImport: confirmStudentExcelImport,
        closeModal: closeModal,
        renderBar: renderBar,
        renderDonut: renderDonut,
        showClassCards: showClassCards,
        loadClassAnalytics: loadClassAnalytics,
        insightNavigate: insightNavigate,
        renderRecommendationsPanel: renderRecommendationsPanel,
        recNavigate: recNavigate,
        bindModalChrome: bindModalChrome,
        bindRouter: bindRouter,
        applyRoute: applyRoute,
        pushTabHash: pushTabHash
    };
    for (var k in api) { if (typeof api[k] === "undefined") delete api[k]; }
    return api;
})();
