/* OMR Check tests: key parsing (numbered paste + bare string), 0.5-mark
   grading, per-question stats, CSV shape, and an end-to-end scan of a
   synthetic 4x15 OMR sheet drawn on canvas, rotated 2.5 degrees. */
function runOMRCheckTests() {
    "use strict";

    var KEY_TEXT = "1. C 2. C 3. C 4. D 5. C 6. D\n" +
        "7. C 8. C 9. D 10. A 11. C 12. D\n" +
        "13. B 14. A 15. A 16. D 17. D 18. B\n" +
        "19. A 20. D 21. A 22. D 23. D 24. A\n" +
        "25. C 26. D 27. D 28. D 29. B 30. D\n" +
        "31. D 32. B 33. B 34. B 35. A 36. B\n" +
        "37. D 38. C 39. A 40. B 41. D 42. C\n" +
        "43. D 44. C 45. D 46. A 47. D 48. C\n" +
        "49. C 50. C 51. B 52. B 53. C 54. B\n" +
        "55. A 56. B 57. A 58. A 59. B 60. D";

    function testKey() {
        var key = [], q;
        for (q = 0; q < 60; q++) key.push("ABCD".charAt((q * 3 + 1) % 4));
        return key;
    }

    function wrongOf(q) {
        return "ABCD".charAt(((q * 3 + 1) % 4 + 1) % 4);
    }

    /* ------------------------- key parsing ------------------------------ */

    TestRunner.suite("OMR Check - key parsing");

    var p = OMRLab.parseKey(KEY_TEXT);
    TestRunner.assertEqual(p.count, 60, "numbered paste yields 60 answers");
    TestRunner.assertEqual(p.mode, "numbered", "numbered format detected");
    TestRunner.assertEqual(p.missing.length, 0, "no missing answers in full key");
    TestRunner.assertEqual(p.key[0], "C", "Q1 = C");
    TestRunner.assertEqual(p.key[3], "D", "Q4 = D");
    TestRunner.assertEqual(p.key[11], "D", "Q12 = D");
    TestRunner.assertEqual(p.key[44], "D", "Q45 = D");
    TestRunner.assertEqual(p.key[59], "D", "Q60 = D");

    var bare = testKey().join("");
    var pb = OMRLab.parseKey(bare);
    TestRunner.assertEqual(pb.mode, "bare", "bare letter string detected");
    TestRunner.assertEqual(pb.count, 60, "bare string yields 60 answers");
    TestRunner.assertEqual(pb.key.join(""), bare, "bare string maps positionally");

    var pd = OMRLab.parseKey("1. A 1. B 2. C");
    TestRunner.assertEqual(pd.key[0], "A", "first duplicate entry wins");
    TestRunner.assertContains(pd.dupes, 1, "duplicate question recorded");
    TestRunner.assertEqual(pd.missing.length, 58, "58 missing answers reported");

    TestRunner.assertEqual(OMRLab.parseKey("").count, 0, "empty input yields nothing");
    TestRunner.assertEqual(OMRLab.parseKey("12. B").key[11], "B", "single entry parses");

    var rt = OMRLab.parseKey(OMRLab.keyToText(testKey()));
    TestRunner.assertEqual(rt.missing.length, 0, "keyToText round-trips through parseKey");

    /* --------------------------- grading -------------------------------- */

    TestRunner.suite("OMR Check - grading (0.5 per MCQ)");

    var key = testKey();
    var answers = key.slice();
    answers[11] = null;                       // Q12 left blank
    answers[4] = wrongOf(4);                  // Q5 wrong

    var g = OMRLab.gradeSheet(key, answers, 0.5);
    TestRunner.assertEqual(g.correct, 58, "58 correct");
    TestRunner.assertEqual(g.wrong, 1, "1 wrong");
    TestRunner.assertEqual(g.blank, 1, "1 blank");
    TestRunner.assertEqual(g.keyed, 60, "60 keyed questions");
    TestRunner.assertEqual(g.marks, 29, "58 x 0.5 = 29 marks");
    TestRunner.assertEqual(g.total, 30, "full paper is 30 marks");
    TestRunner.assertEqual(g.percent, 96.67, "percentage rounded to 96.67");
    TestRunner.assertEqual(g.perQ[11].status, "blank", "Q12 graded blank");
    TestRunner.assertEqual(g.perQ[4].status, "wrong", "Q5 graded wrong");
    TestRunner.assertEqual(g.perQ[0].status, "correct", "Q1 graded correct");

    var g1 = OMRLab.gradeSheet(key, answers, 1);
    TestRunner.assertEqual(g1.total, 60, "1 mark per MCQ scales total to 60");
    TestRunner.assertEqual(g1.marks, 58, "1 mark per MCQ scales marks");

    var gDef = OMRLab.gradeSheet(key, answers, 0);
    TestRunner.assertEqual(gDef.total, 30, "invalid marks-per-Q falls back to 0.5");

    var pk = [], i;
    for (i = 0; i < 60; i++) pk.push(i < 10 ? key[i] : "");
    var gp = OMRLab.gradeSheet(pk, key, 0.5);
    TestRunner.assertEqual(gp.keyed, 10, "partial key grades only 10 questions");
    TestRunner.assertEqual(gp.correct, 10, "partial key: all 10 answered right");
    TestRunner.assertEqual(gp.total, 5, "partial key total = 10 x 0.5");
    TestRunner.assertEqual(gp.perQ[50].status, "nokey", "unkeyed question is not graded");

    /* ------------------------ stats and rolls --------------------------- */

    TestRunner.suite("OMR Check - stats & rolls");

    var a2 = key.slice();
    a2[0] = wrongOf(0);
    var sheets = [
        { roll: "1", fileName: "one.jpg", answers: key.slice(), warnings: [] },
        { roll: "2", fileName: "two.jpg", answers: a2, warnings: ["row-count-mismatch"] }
    ];
    for (i = 0; i < sheets.length; i++) {
        sheets[i].grade = OMRLab.gradeSheet(key, sheets[i].answers, 0.5);
    }

    var stats = OMRLab.questionStats(sheets);
    TestRunner.assertEqual(stats.length, 60, "60 question stat rows");
    TestRunner.assertEqual(stats[0].correct, 1, "Q1: one correct");
    TestRunner.assertEqual(stats[0].wrong, 1, "Q1: one wrong");
    TestRunner.assertEqual(stats[0].accuracy, 50, "Q1 accuracy 50%");
    TestRunner.assertEqual(stats[1].correct, 2, "Q2: both correct");

    TestRunner.assertEqual(OMRLab.nextRollFrom([]), "1", "first roll is 1");
    TestRunner.assertEqual(
        OMRLab.nextRollFrom([{ roll: "1" }, { roll: "2" }, { roll: "4" }]),
        "3", "deleted roll number is reused");
    TestRunner.assertEqual(
        OMRLab.nextRollFrom([{ roll: "x" }, { roll: "7" }]),
        "1", "non-numeric rolls are ignored");

    /* ------------------------------ CSV --------------------------------- */

    TestRunner.suite("OMR Check - CSV export");

    var csv = OMRLab.buildCsv(sheets, key, 0.5);
    var lines = csv.split("\r\n");
    TestRunner.assertEqual(csv.charAt(0), "\uFEFF", "CSV starts with UTF-8 BOM");
    TestRunner.assertTrue(
        csv.indexOf("roll,file,correct,wrong,blank,marks,total,percent,warnings") > 0,
        "summary header row present");
    TestRunner.assertContains(lines,
        "question,correct,wrong,blank,accuracy%",
        "per-question header row present");
    TestRunner.assertEqual(lines.length, 65,
        "1 summary header + 2 sheets + blank + 1 question header + 60 rows");

    /* --------------------- synthetic sheet, end to end ------------------ */

    TestRunner.suite("OMR Check - synthetic sheet scan");

    // Table 1000x900 inside a 1240x1100 sheet: the 1600:1440 rectify
    // target keeps proportions, so bubbles stay circular in canonical
    // space. Rows are deliberately non-uniform (jitter sums to zero).
    // nBlocks = 4 draws Form A (four blocks, sixteen bubble columns);
    // nBlocks = 5 draws the Form B geometry (twenty well-populated
    // columns) that the scanner must refuse as unsupported.
    function buildSyntheticSheet(nBlocks) {
        nBlocks = nBlocks || 4;
        var TW = 1000, TH = 900, L = 120, T = 75;
        var SW = 1240, SH = 1100;
        var bw = TW / nBlocks;
        var col0 = nBlocks === 4 ? 45 : 40;
        var colGap = nBlocks === 4 ? 44 : 42;
        var labX = nBlocks === 4 ? 20 : 16;
        var sheet = document.createElement("canvas");
        sheet.width = SW;
        sheet.height = SH;
        var s = sheet.getContext("2d");
        s.fillStyle = "#ffffff";
        s.fillRect(0, 0, SW, SH);

        var jit = [0, 5, -4, 6, -3, 7, -5, 4, -6, 3, 5, -4, 6, -3, -2];
        var sum = 0, i;
        for (i = 0; i < 15; i++) sum += jit[i];
        var ys = [0];
        for (i = 0; i < 15; i++) ys.push(ys[i] + 60 + jit[i] - sum / 15);

        s.strokeStyle = "#111111";
        s.lineWidth = 3;
        s.beginPath();
        for (i = 0; i <= 15; i++) {
            s.moveTo(L, T + ys[i]);
            s.lineTo(L + TW, T + ys[i]);
        }
        for (i = 0; i <= nBlocks; i++) {
            s.moveTo(L + i * bw, T);
            s.lineTo(L + i * bw, T + TH);
        }
        s.stroke();

        function markFor(q, j) {
            var keyIdx = (q * 3 + 1) % 4;
            if (q === 11) return null;                    // Q12 unanswered
            if (q === 44) {                               // Q45 double-marked
                if (j === keyIdx) return "full";
                if (j === (keyIdx + 1) % 4) return "partial";
                return null;
            }
            if (q === 7 || q === 26 || q === 51) {        // three wrong answers
                return j === (keyIdx + 1) % 4 ? "full" : null;
            }
            return j === keyIdx ? "full" : null;
        }

        s.textAlign = "center";
        s.textBaseline = "middle";
        for (var b = 0; b < nBlocks; b++) {
            var bx = L + b * bw;
            for (var r = 0; r < 15; r++) {
                var q = b * 15 + r;
                var yc = T + (ys[r] + ys[r + 1]) / 2;
                if (q < 60) {
                    s.fillStyle = "#111111";
                    s.font = "bold 12px sans-serif";
                    s.fillText(String(q + 1), bx + labX, yc);
                }
                for (var j = 0; j < 4; j++) {
                    var cx = bx + col0 + j * colGap;
                    s.lineWidth = 2;
                    s.strokeStyle = "#111111";
                    s.beginPath();
                    s.arc(cx, yc, 14.5, 0, Math.PI * 2);
                    s.stroke();
                    s.fillStyle = "#111111";
                    s.font = "bold 8px sans-serif";
                    s.fillText("ABCD".charAt(j), cx, yc + 0.5);
                    var mark = q < 60 ? markFor(q, j) : null;
                    if (mark) {
                        s.beginPath();
                        s.arc(cx, yc, mark === "full" ? 8 + (q % 3) * 0.5 : 6.5,
                            0, Math.PI * 2);
                        s.fill();
                    }
                }
            }
        }

        var rad = 2.5 * Math.PI / 180;
        var cw = Math.ceil(SW * Math.cos(rad) + SH * Math.sin(rad)) + 8;
        var ch = Math.ceil(SW * Math.sin(rad) + SH * Math.cos(rad)) + 8;
        var out = document.createElement("canvas");
        out.width = cw;
        out.height = ch;
        var o = out.getContext("2d");
        o.fillStyle = "#ffffff";
        o.fillRect(0, 0, cw, ch);
        o.translate(cw / 2, ch / 2);
        o.rotate(rad);
        o.drawImage(sheet, -SW / 2, -SH / 2);
        return out;
    }

    var canvas = buildSyntheticSheet();
    var img = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    var res = OMRLab.scan(img);

    TestRunner.assertEqual(res.error || "none", "none",
        "scan throws no internal error");
    TestRunner.assertTrue(res.ok, "synthetic sheet scans successfully");
    TestRunner.assertTrue(res.warnings.indexOf("grid-not-found") < 0,
        "grid found on synthetic sheet");
    TestRunner.assertInRange(Math.abs(res.angle), 1.9, 3.1,
        "deskewed angle close to 2.5 degrees");

    var expected = testKey();
    expected[11] = null;
    expected[7] = wrongOf(7);
    expected[26] = wrongOf(26);
    expected[51] = wrongOf(51);

    var bad = [], q;
    for (q = 0; q < 60; q++) {
        if (res.answers[q] !== expected[q]) bad.push(q + 1);
    }
    TestRunner.assertEqual(bad.join(",") || "none", "none",
        "all 60 answers match the drawn sheet");

    TestRunner.assertNull(res.answers[11], "Q12 read as blank");
    TestRunner.assertTrue(res.multis[44], "Q45 flagged multi-marked");
    TestRunner.assertEqual(res.answers[44], testKey()[44],
        "Q45 strongest bubble equals the key letter");

    var gs = OMRLab.gradeSheet(testKey(), res.answers, 0.5, res.multis);
    TestRunner.assertEqual(gs.correct, 55, "fixture scores 55/60 with Q45 multi");
    TestRunner.assertEqual(gs.wrong, 4, "4 wrong (3 drawn wrong + 1 multi)");
    TestRunner.assertEqual(gs.blank, 1, "1 blank answer");
    TestRunner.assertEqual(gs.marks, 27.5, "27.5 of 30 marks");
    TestRunner.assertEqual(gs.percent, 91.67, "91.67 percent");
    TestRunner.assertEqual(gs.perQ[44].status, "wrong",
        "multi-marked Q45 grades wrong although its answer matches the key");
    var gsOld = OMRLab.gradeSheet(testKey(), res.answers, 0.5);
    TestRunner.assertEqual(gsOld.correct, 56,
        "without a multis array the pre-multi reading is kept");

    /* -------------------- multi-mark and unreadable layout -------------- */

    TestRunner.suite("OMR Check - multi-mark zero & unsupported layout");

    var mAns = key.slice();
    var mFlags = [];
    mFlags[0] = true;                          // Q1 double-marked, matches key
    var gm = OMRLab.gradeSheet(key, mAns, 0.5, mFlags);
    TestRunner.assertEqual(gm.correct, 59, "multi-marked Q1 scores zero");
    TestRunner.assertEqual(gm.wrong, 1, "multi-marked is counted as wrong");
    TestRunner.assertEqual(gm.perQ[0].status, "wrong", "Q1 status is wrong");
    TestRunner.assertEqual(gm.marks, 29.5, "59 x 0.5 = 29.5 marks");

    var mFlags2 = [];
    mFlags2[50] = true;                        // Q51 unkeyed in the partial key
    var gm2 = OMRLab.gradeSheet(pk, key, 0.5, mFlags2);
    TestRunner.assertEqual(gm2.perQ[50].status, "nokey",
        "unkeyed multi-marked question stays nokey");

    var sheetsU = sheets.concat([{
        roll: "3", fileName: "three.jpg",
        answers: OMRLab.emptyAnswers(null),
        warnings: ["unsupported-layout"]
    }]);
    var csvU = OMRLab.buildCsv(sheetsU, key, 0.5);
    var linesU = csvU.split("\r\n");
    TestRunner.assertEqual(linesU.length, 66,
        "unsupported sheet still gets its own CSV row");
    TestRunner.assertContains(linesU,
        ["3", "three.jpg", "", "", "", "", "", "", "unsupported-layout"].join(","),
        "unsupported sheet leaves every numeric cell empty");
    sheetsU[2].grade = null;                   // what gradeAll() assigns
    var statsU = OMRLab.questionStats(sheetsU);
    TestRunner.assertEqual(statsU[0].correct, 1,
        "unsupported sheet is excluded from question stats");
    TestRunner.assertEqual(statsU[0].wrong, 1,
        "graded sheets are still counted in question stats");

    // Same sheet drawn as Form B: five blocks x four columns gives
    // twenty well-populated bubble columns, which the scanner must
    // refuse instead of trimming to a wrong 4x15 lattice.
    var canvasB = buildSyntheticSheet(5);
    var imgB = canvasB.getContext("2d")
        .getImageData(0, 0, canvasB.width, canvasB.height);
    var resB = OMRLab.scan(imgB);
    TestRunner.assertEqual(resB.error || "none", "none",
        "5-block scan throws no internal error");
    TestRunner.assertFalse(resB.ok, "5-block sheet is not read as Form A");
    TestRunner.assertContains(resB.warnings, "unsupported-layout",
        "five column-blocks reported as unsupported layout");
    TestRunner.assertEqual(resB.answers[0], null,
        "unsupported sheet yields no answers");

    /* --------------------------- failure paths -------------------------- */

    TestRunner.suite("OMR Check - failure handling");

    var white = document.createElement("canvas");
    white.width = 600;
    white.height = 600;
    var wctx = white.getContext("2d");
    wctx.fillStyle = "#ffffff";
    wctx.fillRect(0, 0, 600, 600);
    var r2 = OMRLab.scan(wctx.getImageData(0, 0, 600, 600));
    TestRunner.assertFalse(r2.ok, "blank page is not a scannable sheet");
    TestRunner.assertContains(r2.warnings, "grid-not-found",
        "blank page reports grid-not-found");
    TestRunner.assertEqual(r2.answers[0], null, "blank page yields no answers");

    var r3 = OMRLab.scan({});
    TestRunner.assertFalse(r3.ok, "garbage input rejected");
    TestRunner.assertContains(r3.warnings, "scan-error",
        "garbage input reports scan-error");
}
