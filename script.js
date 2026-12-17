window.onload = function() {
    // Similarity data (near-duplicate clusters) loads in parallel and never
    // gates login or the question bank: if it fails, selection just runs
    // without duplicate suppression.
    if (typeof Similarity !== "undefined") {
        var simBase = (typeof QUESTION_BANK_BASE !== "undefined" && QUESTION_BANK_BASE) ? QUESTION_BANK_BASE : "";
        Similarity.load(simBase + "question-bank/similarity-pairs.json");
    }
    LocalDB.open(function() {
        LocalDB.migrateFromLocalStorage();
        loadData();
        // Plan A: zero Firestore reads before login. Flush queued writes and
        // load the JSON bank locally, then restore the session — the role-
        // scoped pull happens only after login (showDashboard on restore,
        // withPostLoginData on a fresh login).
        processSyncQueue();
        function finishStartup() {
            Auth.restoreSession();
            if (Auth.isLoggedIn()) { UI.applyRoute(true); }
        }
        if (typeof QuestionLoader !== "undefined") {
            QuestionLoader.loadAllChapters(function(allQs) {
                runQuestionCleanup(allQs);
                finishStartup();
            });
        } else {
            finishStartup();
        }
    });
};

// Keeps the JSON-bank cleanup from commit 1a1a421 working after the startup
// flow moved: JSON questions win by ID, only bank-missing questions without
// subject/chapter survive, and every JSON question is added exactly once.
// QuestionLoader caches chapters, so the post-login re-run (after a staff
// questions pull) is effectively free. Pass nothing to load the JSON bank.
function runQuestionCleanup(allQs) {
    if (!allQs) {
        if (typeof QuestionLoader === "undefined") return;
        QuestionLoader.loadAllChapters(function(qs) { runQuestionCleanup(qs || []); });
        return;
    }
    if (allQs && allQs.length > 0) {
        var jsonById = {};
        for (var i = 0; i < allQs.length; i++) jsonById[allQs[i].id] = allQs[i];
        var cleaned = [];
        for (var i = 0; i < questions.length; i++) {
            if (jsonById[questions[i].id]) cleaned.push(jsonById[questions[i].id]);
            else if (!questions[i].subject || !questions[i].chapter) cleaned.push(questions[i]);
        }
        for (var i = 0; i < allQs.length; i++) {
            var found = false;
            for (var j = 0; j < cleaned.length; j++) { if (cleaned[j].id === allQs[i].id) { found = true; break; } }
            if (!found) cleaned.push(allQs[i]);
        }
        questions = cleaned;
    } else {
        console.warn("Question bank JSON did not load (" + questions.length + " questions from local cache). Serve the app over Live Server and refresh.");
    }
}

function handleLogin(e) { Auth.handleLogin(e); }
function handleLogout() { Auth.handleLogout(); }
function updateLoginFields() { UI.updateLoginFields(); }
function showStudentTab(tab) { UI.showStudentTab(tab); UI.pushTabHash(tab); }
function showTeacherTab(tab) { UI.showTeacherTab(tab); UI.pushTabHash(tab); }
function showCTTab(tab) { UI.showCTTab(tab); UI.pushTabHash(tab); }
function showParentTab(tab) { UI.showParentTab(tab); UI.pushTabHash(tab); }
function showPrincipalTab(tab) { UI.showPrincipalTab(tab); UI.pushTabHash(tab); }
function startPractice() { UI.startPractice(); }
function displayQuestion() { QuizEngine.displayQuestion(); }
function checkAnswer(sel) { QuizEngine.checkAnswer(sel); }
function nextQuestion() { QuizEngine.nextQuestion(); }
function prevQuestion() { QuizEngine.prevQuestion(); }
function skipQuestion() { QuizEngine.skipQuestion(); }
function jumpToQuestion(idx) { QuizEngine.jumpToQuestion(idx); }
function showReview() { QuizEngine.showReview(); }
function backToDashboard() { QuizEngine.backToDashboard(); }
function showSubjectList() { UI.showSubjectList(); }
function showSubjectChapters(s) { UI.showSubjectChapters(s); }
function showChapterQuizOptions(c, s) { UI.showChapterQuizOptions(c, s); }
function backToChapters() { UI.backToChapters(); }
function showTopicPicker(c, s) { UI.showTopicPicker(c, s); }
function launchTopicPractice(c, s, t) { UI.launchTopicPractice(c, s, t); }
function launchChapterMode(c, s, m) { UI.launchChapterMode(c, s, m); }
function launchQuiz(s, c, t, n) { UI.launchQuiz(s, c, t, n); }
function launchQuickPractice() { UI.launchQuickPractice(); }
function launchChapterTest() { UI.launchChapterTest(); }
function launchFullBookTest() { UI.launchFullBookTest(); }
function launchSubjectFullBook(s) { UI.launchSubjectFullBook(s); }
function launchWeakPractice() { UI.launchWeakPractice(); }
function launchRandomQuiz(s) { UI.launchRandomQuiz(s); }
function showModeDetail(m) { UI.showModeDetail(m); }
function hideModeDetail() { UI.hideModeDetail(); }
function startAssignmentQuiz(i) { UI.startAssignmentQuiz(i); }
function renderBar(n, p, c) { return UI.renderBar(n, p, c); }
function showAddQuestionModal() { UI.showAddQuestionModal(); }
function saveQuestion(e) { UI.saveQuestion(e); }
function editQuestion(id) { UI.editQuestion(id); }
function deleteQuestion(id) { UI.deleteQuestion(id); }
function filterQuestions() { UI.filterQuestions(); }
function showCreateAssignmentModal(k) { UI.showCreateAssignmentModal(k); }
function updateAssignmentTopics() { UI.updateAssignmentTopics(); }
function updateAssignmentSubjects() { UI.updateAssignmentSubjects(); }
function updateAssignmentAvailableCount() { UI.updateAssignmentAvailableCount(); }
function previewAssignmentQuestions() { UI.previewAssignmentQuestions(); }
function saveAssignment(e) { UI.saveAssignment(e); }
function showExamBuilder() { UI.showExamBuilder(); }
function ebSubjectChanged() { UI.ebSubjectChanged(); }
function ebCheck() { UI.ebCheck(); }
function ebGenerate() { UI.ebGenerate(); }
function ebMove(i, d) { UI.ebMove(i, d); }
function ebDelete(i) { UI.ebDelete(i); }
function ebUseAsAssignment() { UI.ebUseAsAssignment(); }
function oeSubjectChanged() { UI.oeSubjectChanged(); }
function oeSelectAll(on) { UI.oeSelectAll(on); }
function oeCheck() { return UI.oeCheck(); }
function oeGenerate() { UI.oeGenerate(); }
function oeMove(i, d) { UI.oeMove(i, d); }
function oeDelete(i) { UI.oeDelete(i); }
function oePrint() { UI.oePrint(); }
function oePrintKey() { UI.oePrintKey(); }
function oePrintOMR() { UI.oePrintOMR(); }
function oeScanSelected() { UI.oeScanSelected(); }
function oeScanRoll(key, value) { UI.oeScanRoll(key, value); }
function oeScanVersion(key, value) { UI.oeScanVersion(key, value); }
function oeScanAns(key, qi, letter) { UI.oeScanAns(key, qi, letter); }
function oeScanSave(key) { UI.oeScanSave(key); }
function oeSaveAll() { UI.oeSaveAll(); }
function oeScanRemove(key) { UI.oeScanRemove(key); }
function oeScanClear() { UI.oeScanClear(); }
function oeApplyKey() { return UI.oeApplyKey(); }
function oeKeyPdfPick() { UI.oeKeyPdfPick(); }
function oeKeyPdfSelected() { UI.oeKeyPdfSelected(); }
function oeKeyFromSaved() { UI.oeKeyFromSaved(); }
function oeMarksChanged() { UI.oeMarksChanged(); }
function oeExportCsv() { UI.oeExportCsv(); }
function oeClearAll() { UI.oeClearAll(); }
function oeZoomOpen(src) { UI.oeZoomOpen(src); }
function oeZoomClose() { UI.oeZoomClose(); }
function oeLoadExam(id) { UI.oeLoadExam(id); }
function oeDeleteExam(id) { UI.oeDeleteExam(id); }
function oeSwitchVersion(i) { UI.oeSwitchVersion(i); }
function editAssignment(i) { UI.editAssignment(i); }
function deleteAssignment(i) { UI.deleteAssignment(i); }
function showAssignmentStatus(i) { UI.showAssignmentStatus(i); }
function hideAssignmentStatus() { UI.hideAssignmentStatus(); }
function showAddTeacherModal() { UI.showAddTeacherModal(); }
function toggleCTClassField() { UI.toggleCTClassField(); }
function addCsPair() { UI.addCsPair(); }
function removeCsPair(i) { UI.removeCsPair(i); }
function saveTeacher(e) { UI.saveTeacher(e); }
function editTeacher(id) { UI.editTeacher(id); }
function deleteTeacher(id) { UI.deleteTeacher(id); }
function exportTeachers() { UI.exportTeachers(); }
function showCreateStudentModal() { UI.showCreateStudentModal(); }
function updateStudentPreview() { UI.updateStudentPreview(); }
function saveStudentAccount(e) { UI.saveStudentAccount(e); }
function editStudentAccount(id) { UI.editStudentAccount(id); }
function deleteStudentAccount(id) { UI.deleteStudentAccount(id); }
function showStudentPassword(id) { UI.showStudentPassword(id); }
function resetStudentPassword(id) { UI.resetStudentPassword(id); }
function resetTeacherPassword(id) { UI.resetTeacherPassword(id); }
function refreshStudentLists() { UI.refreshStudentLists(); }
function showCreateClassModal() { UI.showCreateClassModal(); }
function saveClass(e) { UI.saveClass(e); }
function editClass(i) { UI.editClass(i); }
function deleteClass(i) { UI.deleteClass(i); }
function showExcelImportModal() { UI.showExcelImportModal(); }
function importExcel(e) { UI.importExcel(e); }
function confirmImport() { UI.confirmImport(); }
function showStudentExcelModal() { UI.showStudentExcelModal(); }
function previewStudentExcel(e) { UI.previewStudentExcel(e); }
function confirmStudentExcelImport() { UI.confirmStudentExcelImport(); }
function exportStudentCredentials() { UI.exportStudentCredentials(); }
function doExportCredentials() { UI.doExportCredentials(); }
function closeModal() { UI.closeModal(); }
function loadClassAnalytics(cid) { UI.loadClassAnalytics(cid); }
function insightNavigate(target, entityData) { UI.insightNavigate(target, entityData); }
function recNavigate(target, entityData) { UI.recNavigate(target, entityData); }
function showClassCards() { UI.showClassCards(); }
function markAttendance() { UI.markAttendance(); }
function saveAttendance(e) { UI.saveAttendance(e); }
function dashboardsHide() { UI.dashboardsHide(); }
function manualRefresh() { UI.manualRefresh(); }
function renderClasses() { UI.renderClasses(); }
function renderQuestions() { UI.renderQuestions(); }
function renderAssignments() { UI.renderAssignments(); }
function renderCTOverview() { UI.renderCTOverview(); }
function renderCTStudents() { UI.renderCTStudents(); }
function renderTeacherStudents() { UI.renderTeacherStudents(); }
function renderCTCrossSubject() { UI.renderCTCrossSubject(); }
function renderCTAttendance() { UI.renderCTAttendance(); }
function renderPrincipalSchool() { UI.renderPrincipalSchool(); }
function renderPrincipalClasses() { UI.renderPrincipalClasses(); }
function renderPrincipalTeachers() { UI.renderPrincipalTeachers(); }
function renderPrincipalStudents() { UI.renderPrincipalStudents(); }
function renderPrincipalAnalytics() { UI.renderPrincipalAnalytics(); }
function filterDeepAnalytics(filter, btn) { UI.filterDeepAnalytics(filter, btn); }
function showStudentDrillDown(id) { UI.showStudentDrillDown(id); }
function closeStudentDrillDown() { UI.closeStudentDrillDown(); }

// One-time UI behaviors (ESC/scroll-lock modals + back/forward router).
// Top-level: ui.js is loaded before this file and the DOM exists (scripts
// sit at the end of <body>).
if (window.UI && UI.bindModalChrome) UI.bindModalChrome();
if (window.UI && UI.bindRouter) UI.bindRouter();
