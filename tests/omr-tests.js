function runOMRTests() {

    function makeBuf(W, H, gray) {
        var data = new Uint8ClampedArray(W * H * 4);
        for (var i = 0; i < W * H; i++) {
            data[i * 4] = gray;
            data[i * 4 + 1] = gray;
            data[i * 4 + 2] = gray;
            data[i * 4 + 3] = 255;
        }
        return { data: data, width: W, height: H };
    }

    function setPx(buf, x, y, v) {
        x = x | 0; y = y | 0;
        if (x < 0 || y < 0 || x >= buf.width || y >= buf.height) return;
        var o = (y * buf.width + x) * 4;
        buf.data[o] = v;
        buf.data[o + 1] = v;
        buf.data[o + 2] = v;
    }

    function fillRect(buf, x0, y0, w, h, v) {
        for (var y = y0; y < y0 + h; y++)
            for (var x = x0; x < x0 + w; x++) setPx(buf, x, y, v);
    }

    function hollowRect(buf, x0, y0, w, h, v, t) {
        fillRect(buf, x0, y0, w, t, v);
        fillRect(buf, x0, y0 + h - t, w, t, v);
        fillRect(buf, x0, y0 + t, t, h - 2 * t, v);
        fillRect(buf, x0 + w - t, y0 + t, t, h - 2 * t, v);
    }

    function ring(buf, cx, cy, r, thick, v) {
        for (var y = cy - r - 1; y <= cy + r + 1; y++)
            for (var x = cx - r - 1; x <= cx + r + 1; x++) {
                var dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
                if (d <= r && d >= r - thick) setPx(buf, x, y, v);
            }
    }

    function disc(buf, cx, cy, r, v) {
        for (var y = cy - r - 1; y <= cy + r + 1; y++)
            for (var x = cx - r - 1; x <= cx + r + 1; x++) {
                var dx = x - cx, dy = y - cy;
                if (dx * dx + dy * dy <= r * r) setPx(buf, x, y, v);
            }
    }

    // Grid ink for the fixture sheet below: pure noise for the corner and
    // rectify tests, drawn column-major like the printed sheet. The
    // scanner no longer owns a layout helper - OMRLab.scan validates the
    // real PCBC lattice by counting its 60 cells - so the shape lives
    // here with the fixture that needs it.
    function fixtureBlocks(qCount) {
        var N = qCount | 0;
        var blocks = [];
        if (N <= 0) return { blocks: blocks };
        if (N <= 40) {
            var cols = Math.min(5, Math.max(1, Math.ceil(N / 8)));
            blocks.push({ start: 0, count: N, cols: cols, rows: Math.ceil(N / cols) });
        } else {
            var rest = N - 40;
            var cols2 = Math.min(5, Math.max(1, rest));
            blocks.push({ start: 0, count: 40, cols: 5, rows: 8 });
            blocks.push({ start: 40, count: rest, cols: cols2, rows: Math.ceil(rest / cols2) });
        }
        return { blocks: blocks };
    }

    function buildSheet(opts) {
        opts = opts || {};
        var W = 1240, H = 1754;
        var buf = makeBuf(W, H, 245);
        var anchors = [[48, 48], [1192, 48], [1192, 1706], [48, 1706]];
        for (var a = 0; a < anchors.length; a++) fillRect(buf, anchors[a][0] - 33, anchors[a][1] - 33, 66, 66, 10);

        var i;
        // Header noise the scanner must ignore, at the new layout's
        // measured positions (fractions of the 1754px canonical height):
        // big title glyphs near the top, instruction/banner text rows
        // (~0.236H / ~0.26H, both above the 0.30H grid cut but under
        // the 16px mark filter), the legend guide boxes at top-right
        // (x > 0.8W, deliberately drawn INSIDE the 0.12H-0.17H version
        // window to prove the x-exclusion keeps them out of the band
        // tie-break), the handwritten Roll No. boxes (~0.205H, five
        // hollow squares below the window so they can never tie with a
        // 3-label version band).
        for (i = 0; i < 12; i++) fillRect(buf, 320 + i * 26, 78, 20, 24, 70);

        var labels = opts.labels || ["A", "B", "C"];
        // Version bubbles: standalone centered row at ~0.135H, x
        // 740-828 (all left of 0.8W), matching the rendered sheet.
        for (i = 0; i < labels.length; i++) {
            var vx = 740 + i * 44;
            if (i === opts.versionIdx) disc(buf, vx, 237, 13, 25);
            else ring(buf, vx, 237, 13, 3, 40);
        }
        // Legend guide boxes: a 3-cell band inside the window but right
        // of 0.8W - without the x-filter it would tie with (and beat,
        // being rightmost) a 3-label version box.
        for (i = 0; i < 3; i++) ring(buf, 1020 + i * 39, 215, 13, 3, 40);
        // Five hollow roll boxes (~0.205H), outside the window.
        for (i = 0; i < 5; i++) ring(buf, 164 + i * 59, 360, 13, 3, 40);
        // Instruction/banner glyph rows.
        for (i = 0; i < 18; i++) fillRect(buf, 300 + i * 30, 414, 14, 14, 70);
        for (i = 0; i < 24; i++) fillRect(buf, 260 + i * 30, 470, 14, 14, 70);

        var N = opts.qCount | 0;
        var layout = fixtureBlocks(N);
        var ans = opts.answers || [];
        for (var bi = 0; bi < layout.blocks.length; bi++) {
            var blk = layout.blocks[bi];
            // Grid top ~0.313H (measured cell0 cy 0.327H); second block
            // keeps the real sheet's 581px stack gap.
            var y0 = 574 + (bi > 0 ? 384 + 197 : 0);
            for (var j = 0; j < blk.cols; j++) {
                var colX = 85 + j * 220;
                for (var r = 0; r < blk.rows; r++) {
                    var qi = blk.start + j * blk.rows + r;
                    if (qi >= N) break;
                    var ry = y0 + r * 48;
                    fillRect(buf, colX + 8, ry - 9, 18, 18, 70);
                    var letter = ans[qi] || "";
                    for (var b = 0; b < 4; b++) {
                        if (letter !== "" && "ABCD".charAt(b) === letter) disc(buf, colX + 50 + b * 39, ry, 13, 25);
                        else ring(buf, colX + 50 + b * 39, ry, 13, 3, 40);
                    }
                }
            }
        }
        return { data: buf.data, width: W, height: H };
    }

    TestRunner.suite("OMR Scanner - primitives");

    var hist = new Uint8Array(1000);
    for (var hi = 0; hi < 400; hi++) hist[hi] = 50;
    for (hi = 400; hi < 1000; hi++) hist[hi] = 220;
    var th = OMR.otsu(hist);
    TestRunner.assert(th >= 50 && th < 220, "otsu splits bimodal data (got " + th + ")");

    var truth = ["A", "C", "B", "D", "A", "B", "C", "D", "A", "B"];
    var sheet = buildSheet({ qCount: 10, answers: truth, roll: "9B01", versionIdx: 1, labels: ["A", "B", "C"] });
    var gray = OMR.toGray(sheet);
    TestRunner.assertEqual(gray.width, 1240, "toGray keeps width");

    var corners = OMR.findCornerSquares(gray);
    TestRunner.assertNotNull(corners, "4 corner squares detected");
    if (corners) {
        TestRunner.assertEqual(corners.length, 4, "exactly 4 corners");
        TestRunner.assert(Math.abs(corners[0].cx - 48) < 10 && Math.abs(corners[0].cy - 48) < 10, "TL corner near anchor");
        TestRunner.assert(corners[1].cx > 1100 && corners[1].cy < 100, "TR corner near anchor");
        TestRunner.assert(corners[2].cx > 1100 && corners[2].cy > 1600, "BR corner near anchor");
        TestRunner.assert(corners[3].cx < 100 && corners[3].cy > 1600, "BL corner near anchor");
    }

    var rect = corners ? OMR.rectify(gray, corners, 1240, 1754, 48) : null;
    TestRunner.assertNotNull(rect, "rectify produces output");
    if (rect) {
        TestRunner.assertEqual(rect.width, 1240, "rectified width");
        TestRunner.assert(rect.data[48 * 1240 + 48] < 120, "corner anchor maps to dark pixel");
        TestRunner.assert(rect.data[877 * 1240 + 620] > 200, "sheet center stays white");
    }

    TestRunner.suite("OMR Sheet generator - PCBC structure");

    // The printed sheet is always the full 60-cell PCBC lattice, whatever
    // the paper's length: OMRLab.scan validates a page by counting cells,
    // so a short paper prints blank question numbers instead of dropping
    // cells (a trimmed lattice comes back as unsupported-layout).
    function qnTexts(grid) {
        var out = [], cells = grid.querySelectorAll(".omr-cell"), i, qn;
        for (i = 0; i < cells.length; i++) {
            qn = cells[i].querySelector(".omr-qn");
            out.push(qn ? qn.textContent : "");
        }
        return out;
    }

    var expU = [], expL = [], j, r;
    for (j = 0; j < 5; j++) for (r = 0; r < 8; r++) expU.push(String(j * 8 + r + 1));
    for (j = 0; j < 5; j++) for (r = 0; r < 4; r++) expL.push(String(40 + j * 4 + r + 1));

    var qs60 = [];
    for (i = 0; i < 60; i++) qs60.push({ id: "q" + (i + 1) });
    var gmeta = { title: "T & <X>", time: "60", marks: 30, versionLabels: ["A", "B"] };
    var h60 = UI.oeBuildOMRHTML(gmeta, qs60);
    var d60 = document.createElement("div");
    d60.innerHTML = h60;
    var grids = d60.querySelectorAll(".omr-grid");
    TestRunner.assertEqual((h60.match(/class="omr-corner/g) || []).length, 4, "4 corner squares");
    TestRunner.assertEqual((h60.match(/class="omr-banner/g) || []).length, 2, "one sequence banner per table");
    TestRunner.assertEqual(grids.length, 2, "two answer tables (8-row + 4-row)");
    TestRunner.assertEqual(d60.querySelectorAll(".omr-cell").length, 60, "60 cells printed");
    TestRunner.assertEqual(grids[0].querySelectorAll(".omr-col").length, 5, "upper table: 5 groups");
    TestRunner.assertEqual(grids[1].querySelectorAll(".omr-col").length, 5, "lower table: 5 groups");
    TestRunner.assertEqual(grids[0].querySelectorAll(".omr-col")[0]
        .querySelectorAll(".omr-cell").length, 8, "upper table: 8 rows");
    TestRunner.assertEqual(grids[1].querySelectorAll(".omr-col")[0]
        .querySelectorAll(".omr-cell").length, 4, "lower table: 4 rows");
    TestRunner.assertEqual(qnTexts(grids[0]).join(","), expU.join(","),
        "upper table numbers 1-40 block-major");
    TestRunner.assertEqual(qnTexts(grids[1]).join(","), expL.join(","),
        "lower table numbers 41-60 block-major");
    TestRunner.assertEqual((h60.match(/omr-fill/g) || []).length, 1,
        "only the legend example is pre-shaded");
    TestRunner.assertEqual(d60.querySelector(".omr-vbubs")
        .querySelectorAll(".omr-fill").length, 0, "version bubbles are never pre-filled");
    TestRunner.assert(h60.indexOf("T &amp; &lt;X&gt;") !== -1, "title is HTML-escaped");

    var qs30 = [];
    for (i = 0; i < 30; i++) qs30.push({ id: "q" + (i + 1) });
    var d30 = document.createElement("div");
    d30.innerHTML = UI.oeBuildOMRHTML(gmeta, qs30);
    var grids30 = d30.querySelectorAll(".omr-grid");
    TestRunner.assertEqual(d30.querySelectorAll(".omr-cell").length, 60,
        "30-question paper still prints 60 cells");
    var up30 = qnTexts(grids30[0]), num30 = [];
    for (i = 0; i < up30.length; i++) if (up30[i] !== "") num30.push(up30[i]);
    TestRunner.assertEqual(num30.join(","), expU.slice(0, 30).join(","),
        "questions 1-30 keep their numbers, 31-40 print blank");
    var lo30 = qnTexts(grids30[1]), lowerBlank = true;
    for (i = 0; i < lo30.length; i++) if (lo30[i] !== "") lowerBlank = false;
    TestRunner.assertTrue(lowerBlank, "questions 41-60 print blank numbers");

    var d0 = document.createElement("div");
    d0.innerHTML = UI.oeBuildOMRHTML({}, []);
    var emptyBlank = true;
    var emptyQ = qnTexts(d0.querySelectorAll(".omr-grid")[0]);
    for (i = 0; i < emptyQ.length; i++) if (emptyQ[i] !== "") emptyBlank = false;
    TestRunner.assertEqual(d0.querySelectorAll(".omr-cell").length, 60,
        "empty paper still prints the full lattice");
    TestRunner.assertTrue(emptyBlank, "empty paper prints no question numbers");

    TestRunner.suite("OMR Scanner - grading");
    var gqs = [
        { id: "q1", answer: "B", options: ["x", "y", "z", "w"], topic: "T1", difficulty: "easy" },
        { id: "q2", answer: "D", options: ["x", "y", "z", "w"], topic: "T2", difficulty: "hard" },
        { id: "q3", answer: "y", options: ["x", "y", "z", "w"], topic: "T1", difficulty: "medium" }
    ];
    var g1 = ExamEngine.gradeDetected(gqs, ["B", "A", "B"]);
    TestRunner.assertEqual(g1.score, 2, "two correct of three");
    TestRunner.assertEqual(g1.total, 3, "total matches questions");
    TestRunner.assertEqual(g1.percentage, 66.67, "percentage computed");
    TestRunner.assertEqual(g1.questions[0].correct, true, "B marked correct");
    TestRunner.assertEqual(g1.questions[1].correct, false, "A wrong for D");
    TestRunner.assertEqual(g1.questions[2].correct, true, "answer-as-text mapped to letter B");
    TestRunner.assertEqual(g1.questions[2].correctAnswer, "B", "normAnswerLetter maps option text");
    TestRunner.assertEqual(g1.questions[1].difficulty, "hard", "difficulty carried into attempt record");

    var g2 = ExamEngine.gradeDetected(gqs, [null, "D", "B"]);
    TestRunner.assertEqual(g2.score, 2, "blank answer not correct");
    TestRunner.assertEqual(g2.questions[0].selectedAnswer, null, "null preserved as no answer");

    var g3 = ExamEngine.gradeDetected(null, null);
    TestRunner.assertEqual(g3.total, 0, "empty input safe");
    TestRunner.assertEqual(g3.score, 0, "empty input scores 0");

    TestRunner.assertEqual(ExamEngine.normAnswerLetter({ answer: "c" }), "C", "lowercase answer normalized");
}
