/* OMR Check - standalone local checker for the board-style SSC-I OMR sheet
   used in the 30-mark exam (4 blocks x 15 rows, 60 MCQs, A-D bubbles, no
   corner squares). Runs as its own page served by the local dev server and
   reuses only the image primitives exported by omrScanner.js - the main
   app and its photo scanner are never touched by this file. */
var OMRLab = (function () {
    "use strict";

    var ROWS = 15;
    var BLOCKS = 4;
    var OPTS = 4;
    var QCOUNT = ROWS * BLOCKS;             // 60 questions
    var COLS = BLOCKS * OPTS;               // 16 bubble columns in the grid
    var CANON_W = 1600;
    var CANON_H = 1440;
    var LETTERS = "ABCD";
    var DB_NAME = "IMSG_LearningHub";
    var MAX_SIDE = 1600;
    var KEY_STORE = "omrCheckKeyText";
    var MARKS_STORE = "omrCheckMarks";
    var SHEETS_STORE = "omrCheckSheets";

    function emptyAnswers(fill) {
        var out = [], i;
        for (i = 0; i < QCOUNT; i++) out.push(fill === undefined ? null : fill);
        return out;
    }

    /* ------------------------------ key ---------------------------------- */

    // Accepts the teacher's numbered paste ("1. C 2. C ...") or a bare
    // letter string ("CDCD..."). Numbered entries win when both appear.
    function parseKey(text) {
        text = String(text || "");
        var key = emptyAnswers(""), i;
        var re = /(\d{1,2})\s*[.):\-]?\s*[("']?\s*([A-Da-d])/g;
        var m, hits = 0, dupes = [], bad = [];
        while ((m = re.exec(text)) !== null) {
            var n = parseInt(m[1], 10);
            var letter = m[2].toUpperCase();
            if (n < 1 || n > QCOUNT) { bad.push(n); continue; }
            if (key[n - 1]) { dupes.push(n); continue; }
            key[n - 1] = letter;
            hits++;
        }
        if (hits === 0) {
            var bare = text.toUpperCase().replace(/[^A-D]/g, "");
            for (i = 0; i < QCOUNT && i < bare.length; i++) key[i] = bare.charAt(i);
            hits = Math.min(QCOUNT, bare.length);
            return { key: key, mode: "bare", count: hits, missing: missingOf(key),
                     dupes: [], bad: [] };
        }
        return { key: key, mode: "numbered", count: hits, missing: missingOf(key),
                 dupes: dupes, bad: bad };
    }

    function missingOf(key) {
        var out = [], i;
        for (i = 0; i < QCOUNT; i++) if (!key[i]) out.push(i + 1);
        return out;
    }

    function keyToText(key) {
        var parts = [], i;
        for (i = 0; i < QCOUNT; i++) {
            parts.push((i + 1) + ". " + (key[i] || "-"));
            if ((i + 1) % 6 === 0) parts.push("\n");
        }
        return parts.join(" ").replace(/\s+\n/g, "\n").replace(/\s+$/, "");
    }

    // Same rule as ExamEngine.normAnswerLetter: a bare letter stands, an
    // option-text answer resolves to its index.
    function normLetter(answer, options) {
        var a = String(answer === undefined || answer === null ? "" : answer)
            .trim().toUpperCase();
        if (a.length === 1 && LETTERS.indexOf(a) >= 0) return a;
        options = options || [];
        for (var i = 0; i < options.length; i++) {
            if (String(options[i]) === String(answer)) return LETTERS.charAt(i);
        }
        return a ? a.charAt(0) : "";
    }

    /* ---------------------------- grading -------------------------------- */

    // Answers may be a letter, null (blank), or a multi-marked entry. A
    // question with no key letter is ungraded: it is excluded from every
    // count so a partial key can never inflate "wrong". More than one
    // bubble on a question scores zero even when the strongest bubble
    // happens to match the key - "multis" is an optional parallel array
    // of flags from the scanner (absent for hand-built fixtures).
    function gradeSheet(key, answers, marksPerQ, multis) {
        key = key || [];
        answers = answers || [];
        var mpq = Number(marksPerQ);
        if (!isFinite(mpq) || mpq <= 0) mpq = 0.5;
        var correct = 0, wrong = 0, blank = 0, keyed = 0, i;
        var perQ = [];
        for (i = 0; i < QCOUNT; i++) {
            var k = key[i] || "";
            var given = answers[i] || null;
            var multi = !!(multis && multis[i]);
            var status = "nokey";
            if (k) {
                keyed++;
                if (multi) { status = "wrong"; wrong++; }
                else if (given === k) { status = "correct"; correct++; }
                else if (given) { status = "wrong"; wrong++; }
                else { status = "blank"; blank++; }
            }
            perQ.push({ status: status, expected: k || "", given: given });
        }
        var marks = Math.round(correct * mpq * 100) / 100;
        var total = Math.round(keyed * mpq * 100) / 100;
        var percent = keyed ? Math.round((correct / keyed) * 10000) / 100 : 0;
        return { correct: correct, wrong: wrong, blank: blank, keyed: keyed,
                 marks: marks, total: total, percent: percent, perQ: perQ };
    }

    // A sheet whose layout this checker cannot read (the Form B pages
    // inside a mixed PDF) carries the unsupported-layout warning. It is
    // never graded, so its empty answers can never drag the class
    // average down or inflate "wrong".
    function isUnsupported(sheet) {
        return !!(sheet && sheet.warnings &&
            sheet.warnings.indexOf("unsupported-layout") >= 0);
    }

    // Per-question accuracy across graded sheets: how many students got
    // each question right, wrong, left blank (of the sheets that carry a
    // key letter for it).
    function questionStats(sheets) {
        sheets = sheets || [];
        var out = [], i, q;
        for (q = 0; q < QCOUNT; q++) {
            out.push({ q: q + 1, correct: 0, wrong: 0, blank: 0, accuracy: 0 });
        }
        for (i = 0; i < sheets.length; i++) {
            var g = sheets[i].grade;
            if (!g || !g.perQ) continue;
            for (q = 0; q < QCOUNT; q++) {
                var st = g.perQ[q] && g.perQ[q].status;
                if (st === "correct") out[q].correct++;
                else if (st === "wrong") out[q].wrong++;
                else if (st === "blank") out[q].blank++;
            }
        }
        for (q = 0; q < QCOUNT; q++) {
            var answered = out[q].correct + out[q].wrong;
            out[q].accuracy = answered
                ? Math.round((out[q].correct / answered) * 10000) / 100 : 0;
        }
        return out;
    }

    // Rolls follow upload order; after a deletion the smallest unused
    // number is handed out so nothing collides.
    function nextRollFrom(sheets) {
        sheets = sheets || [];
        var used = {}, i;
        for (i = 0; i < sheets.length; i++) {
            var n = parseInt(String(sheets[i].roll || ""), 10);
            if (n >= 1) used[n] = true;
        }
        var next = 1;
        while (used[next]) next++;
        return String(next);
    }

    /* ------------------------- image pipeline ---------------------------- */

    function wrap(data, w, h) {
        return { data: data, width: w, height: h };
    }

    // 2x box downscale used only for the cheap angle sweep.
    function halfScale(g) {
        var w = Math.max(1, g.width >> 1), h = Math.max(1, g.height >> 1);
        var out = new Uint8Array(w * h);
        for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
                var sx = Math.min(g.width - 1, x * 2), sy = Math.min(g.height - 1, y * 2);
                var sx1 = Math.min(g.width - 1, sx + 1), sy1 = Math.min(g.height - 1, sy + 1);
                out[y * w + x] = (g.data[sy * g.width + sx] + g.data[sy * g.width + sx1] +
                    g.data[sy1 * g.width + sx] + g.data[sy1 * g.width + sx1] + 2) >> 2;
            }
        }
        return wrap(out, w, h);
    }

    // Sharpness of the horizontal-line projection at angle theta (radians):
    // aligned table borders pile into few bins and score high.
    function projectScore(g, theta, cutoff) {
        var cos = Math.cos(theta), sin = Math.sin(theta);
        var W = g.width, H = g.height;
        var n = Math.ceil(H * Math.abs(cos) + W * Math.abs(sin)) + 4;
        var off = Math.ceil(W * Math.abs(sin)) + 2;
        var hist = new Float64Array(n);
        var i, bin;
        for (i = 0; i < g.data.length; i++) {
            if (g.data[i] > cutoff) continue;
            var x = i % W, y = (i / W) | 0;
            bin = Math.round(y * cos - x * sin) + off;
            if (bin >= 0 && bin < n) hist[bin]++;
        }
        var score = 0;
        for (i = 0; i < n; i++) score += hist[i] * hist[i];
        return score;
    }

    // Deskew: coarse +-8 deg sweep at 0.5 deg, then a 0.1 deg refinement.
    // Returns degrees (positive = table tilted down to the right).
    function findAngle(g) {
        var half = halfScale(g);
        var cutoff = OMR.otsu(half.data);
        var best = 0, bestScore = -1, deg;
        for (deg = -8; deg <= 8.0001; deg += 0.5) {
            var s = projectScore(half, deg * Math.PI / 180, cutoff);
            if (s > bestScore) { bestScore = s; best = deg; }
        }
        var fine = best;
        for (deg = best - 0.6; deg <= best + 0.6001; deg += 0.1) {
            var sf = projectScore(half, deg * Math.PI / 180, cutoff);
            if (sf > bestScore) { bestScore = sf; fine = deg; }
        }
        return Math.round(fine * 10) / 10;
    }

    // Rotate content by deg into a bounding-box canvas (no clipping), or
    // near-zero angle short-circuits to the original image.
    function rotateImage(g, deg) {
        if (Math.abs(deg) < 0.01) return g;
        var rad = deg * Math.PI / 180;
        var cos = Math.cos(rad), sin = Math.sin(rad);
        var W = g.width, H = g.height;
        var nw = Math.ceil(Math.abs(W * cos) + Math.abs(H * sin));
        var nh = Math.ceil(Math.abs(W * sin) + Math.abs(H * cos));
        var out = new Uint8Array(nw * nh);
        var dcx = nw / 2, dcy = nh / 2, scx = W / 2, scy = H / 2;
        var y, x;
        for (y = 0; y < nh; y++) {
            for (x = 0; x < nw; x++) {
                var dx = x - dcx + 0.5, dy = y - dcy + 0.5;
                var sx = cos * dx - sin * dy + scx;
                var sy = sin * dx + cos * dy + scy;
                if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) {
                    out[y * nw + x] = 255;
                    continue;
                }
                var x0 = sx | 0, y0 = sy | 0;
                var x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1);
                var fx = sx - x0, fy = sy - y0;
                var p00 = g.data[y0 * W + x0], p10 = g.data[y0 * W + x1];
                var p01 = g.data[y1 * W + x0], p11 = g.data[y1 * W + x1];
                out[y * nw + x] = ((p00 * (1 - fx) + p10 * fx) * (1 - fy) +
                    (p01 * (1 - fx) + p11 * fx) * fy) | 0;
            }
        }
        return wrap(out, nw, nh);
    }

    // Project dark pixels onto the y axis (image already deskewed) and
    // return local maxima above a prominence floor.
    function rowHistogram(g, cutoff) {
        var W = g.width, H = g.height;
        var hist = new Float64Array(H);
        var i;
        for (i = 0; i < g.data.length; i++) {
            if (g.data[i] <= cutoff) hist[(i / W) | 0]++;
        }
        return hist;
    }

    function extractPeaks(hist) {
        var max = 0, i;
        for (i = 0; i < hist.length; i++) if (hist[i] > max) max = hist[i];
        if (max <= 0) return { peaks: [], hist: hist };
        var floor = Math.max(25, max * 0.15);
        var peaks = [];
        for (i = 1; i < hist.length - 1; i++) {
            if (hist[i] >= floor && hist[i] >= hist[i - 1] && hist[i] > hist[i + 1]) {
                peaks.push({ y: i, v: hist[i] });
            }
        }
        return { peaks: peaks, hist: hist };
    }

    // Longest contiguous dark run along a horizontal candidate line.
    // Table borders run nearly the full width, while row-centre marks
    // (digits and filled bubbles) break at the gaps between the four
    // column blocks - so this separates the true grid from ladders that
    // form on bubble bands at half the row spacing.
    function lineRun(g, cutoff, y) {
        var W = g.width, H = g.height;
        var best = 0, run = 0, x, dy, yy;
        for (x = 0; x < W; x += 4) {
            var on = false;
            for (dy = -5; dy <= 5; dy++) {
                yy = Math.round(y) + dy;
                if (yy < 0 || yy >= H) continue;
                if (g.data[yy * W + x] <= cutoff) { on = true; break; }
            }
            if (on) { run += 4; if (run > best) best = run; }
            else run = 0;
        }
        return best;
    }

    // Fit a chain of (rows + 1) evenly progressing lines onto the peaks.
    // Bubble rows can raise their own projection peaks at half the table
    // spacing, so the fit tries 1x/2x/3x the median gap as starting
    // spacings. Candidates are ranked by summed line-run length first
    // (real borders beat scattered row marks), then matched count, then
    // histogram weight. At least rows slots must be real peaks.
    function chainLines(peaks, rows, g, cutoff, dbg) {
        var need = rows + 1;
        if (peaks.length < need - 1) return null;
        // Table borders produce far stronger projection peaks than bubble
        // rings or row-centre marks, so the spacing median is taken from
        // the strong peaks alone - otherwise ring sub-peaks shrink the
        // median to a fraction of the true row spacing and no hypothesis
        // ever lands on the real grid.
        var maxV = 0, i;
        for (i = 0; i < peaks.length; i++) if (peaks[i].v > maxV) maxV = peaks[i].v;
        var strongY = [];
        for (i = 0; i < peaks.length; i++) {
            if (peaks[i].v >= maxV * 0.5) strongY.push(peaks[i].y);
        }
        var diffs = [];
        for (i = 1; i < strongY.length; i++) {
            var d = strongY[i] - strongY[i - 1];
            if (d > 4) diffs.push(d);
        }
        if (diffs.length === 0) {
            for (i = 1; i < peaks.length; i++) {
                var d2 = peaks[i].y - peaks[i - 1].y;
                if (d2 > 4) diffs.push(d2);
            }
        }
        if (diffs.length === 0) return null;
        diffs.sort(function (a, b) { return a - b; });
        var med = diffs[diffs.length >> 1];
        if (med <= 4) return null;
        // Extra multiples cover sheets whose strong peaks are sparse or
        // whose borders are broken into segments.
        var hyps = [med, med * 2, med * 3, med * 4];
        var best = null, bestRun = -1, bestMatched = 0, bestScore = -1;
        var hi, s, slot, k;
        for (hi = 0; hi < hyps.length; hi++) {
            var spacing0 = hyps[hi];
            if (spacing0 <= 4) continue;
            var tol = spacing0 * 0.45;
            for (s = 0; s < peaks.length; s++) {
                var used = {};
                var chosen = [{ y: peaks[s].y, matched: true, v: peaks[s].v }];
                used[s] = true;
                var spacing = spacing0;
                var prev = peaks[s].y;
                for (slot = 1; slot < need; slot++) {
                    var target = prev + spacing;
                    var pick = -1, pickDist = tol;
                    for (k = 0; k < peaks.length; k++) {
                        if (used[k]) continue;
                        var dist = Math.abs(peaks[k].y - target);
                        if (dist <= pickDist) { pickDist = dist; pick = k; }
                    }
                    if (pick >= 0) {
                        used[pick] = true;
                        chosen.push({ y: peaks[pick].y, matched: true, v: peaks[pick].v });
                        prev = peaks[pick].y;
                        spacing = (prev - chosen[0].y) / slot;
                    } else {
                        chosen.push({ y: target, matched: false, v: 0 });
                        prev = target;
                    }
                }
                var score = 0, matched = 0;
                for (k = 0; k < chosen.length; k++) {
                    if (chosen[k].matched) { score += chosen[k].v; matched++; }
                }
                if (matched >= rows) {
                    var runSum = 0;
                    for (k = 0; k < chosen.length; k++) {
                        if (chosen[k].matched) runSum += lineRun(g, cutoff, chosen[k].y);
                    }
                    if (dbg) {
                        dbg.push({ hyp: spacing0, y0: chosen[0].y,
                                   y1: chosen[need - 1].y, run: runSum,
                                   matched: matched, score: score });
                    }
                    if (runSum > bestRun ||
                        (runSum === bestRun && matched > bestMatched) ||
                        (runSum === bestRun && matched === bestMatched &&
                            score > bestScore)) {
                        bestRun = runSum;
                        bestMatched = matched;
                        bestScore = score;
                        best = chosen;
                    }
                }
            }
        }
        return best;
    }

    function countMatched(chain) {
        var n = 0, i;
        for (i = 0; i < chain.length; i++) if (chain[i].matched) n++;
        return n;
    }

    // Local refine of one chain line: a joint tilt/offset search scored
    // with a narrow band. A wide band would let a wrong tilt hide behind
    // the band's own width, so the tilt is only trusted when the line
    // tracks the border from edge to edge. Candidates are tried from the
    // neutral fit outwards, so ties keep the smallest correction.
    function lineFit(g, cutoff, baseY) {
        var W = g.width, H = g.height;
        var degs = [0], offs = [0], k;
        for (k = 1; k <= 8; k++) { degs.push(-k * 0.5); degs.push(k * 0.5); }
        for (k = 1; k <= 9; k++) { offs.push(-k); offs.push(k); }
        var bestTan = 0, bestY = baseY, bestCount = -1;
        var di, oi, x, dy;
        for (di = 0; di < degs.length; di++) {
            var tan = Math.tan(degs[di] * Math.PI / 180);
            for (oi = 0; oi < offs.length; oi++) {
                var y0 = baseY + offs[oi];
                var count = 0;
                for (x = 0; x < W; x += 4) {
                    var y = y0 + tan * (x - W / 2);
                    for (dy = -3; dy <= 3; dy++) {
                        var yy = Math.round(y) + dy;
                        if (yy < 0 || yy >= H) continue;
                        if (g.data[yy * W + x] <= cutoff) { count++; break; }
                    }
                }
                if (count > bestCount) {
                    bestCount = count;
                    bestTan = tan;
                    bestY = y0;
                }
            }
        }
        return { y: bestY, tan: bestTan };
    }

    // Horizontal extent of a fitted line: contiguous dark runs along a
    // window wide enough to follow the border's wander, gaps up to 80px
    // bridged, runs shorter than max(60, 12% of width) ignored. Returns
    // null when the line carries no usable ink.
    function lineExtent(g, cutoff, line) {
        var W = g.width, H = g.height;
        var dark = new Uint8Array(W);
        var x, dy, y;
        for (x = 0; x < W; x++) {
            y = line.y + line.tan * (x - W / 2);
            for (dy = -7; dy <= 7; dy++) {
                var yy = Math.round(y) + dy;
                if (yy < 0 || yy >= H) continue;
                if (g.data[yy * W + x] <= cutoff) { dark[x] = 1; break; }
            }
        }
        var minRun = Math.max(60, Math.round(W * 0.12));
        var runs = [], start = -1;
        for (x = 0; x <= W; x++) {
            var on = x < W && dark[x];
            if (on && start < 0) start = x;
            if (!on && start >= 0) {
                if (x - start >= minRun) runs.push({ x0: start, x1: x - 1 });
                start = -1;
            }
        }
        if (runs.length === 0) return null;
        var merged = [runs[0]], i;
        for (i = 1; i < runs.length; i++) {
            if (runs[i].x0 - merged[merged.length - 1].x1 <= 80) {
                merged[merged.length - 1].x1 = runs[i].x1;
            } else {
                merged.push({ x0: runs[i].x0, x1: runs[i].x1 });
            }
        }
        var bestRun = merged[0];
        for (i = 1; i < merged.length; i++) {
            if (merged[i].x1 - merged[i].x0 > bestRun.x1 - bestRun.x0) bestRun = merged[i];
        }
        return { x0: bestRun.x0, x1: bestRun.x1 };
    }

    /* --------------------- rectify + lattice ---------------------------- */

    // Row centers in canonical space: the quad is built from the table's
    // own vertical rules, so rectification lands the first row border on
    // y = 0 and the last on y = CANON_H, and the fifteen row centers fall
    // at even sixteenths of that height. sampleGrid()'s snap to a nearby
    // detected bubble covers the small residual this leaves on sheets
    // whose printed rows are not perfectly even.
    function latticeRows() {
        var rowY = [], i;
        for (i = 0; i < ROWS; i++) {
            rowY.push(CANON_H * (i + 0.5) / ROWS);
        }
        return rowY;
    }

    // Bubble columns from the rectified image: ring/filled components of
    // bubble size only (digits and table borders are filtered out), then
    // clustered on x. Must resolve to exactly COLS columns.
    function latticeCols(rect, why) {
        var thr = OMR.otsu(rect.data);
        var comps = OMR.components(rect.data, CANON_W, CANON_H, thr);
        var cells = [], i;
        for (i = 0; i < comps.length; i++) {
            var c = comps[i];
            var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
            if (w < 34 || w > 70 || h < 34 || h > 70) continue;
            if (c.area < 60) continue;
            cells.push({ cx: c.cx, cy: c.cy });
        }
        if (cells.length === 0) {
            if (why) {
                var sizes = {}, k;
                for (k = 0; k < comps.length && k < 400; k++) {
                    var cw = comps[k].x1 - comps[k].x0 + 1;
                    var ch = comps[k].y1 - comps[k].y0 + 1;
                    var sig = (cw >> 4) + "x" + (ch >> 4);
                    sizes[sig] = (sizes[sig] || 0) + 1;
                }
                var top = [], ks;
                for (ks in sizes) if (sizes.hasOwnProperty(ks)) top.push({ s: ks, n: sizes[ks] });
                top.sort(function (a, b) { return b.n - a.n; });
                var topStr = [];
                for (ks = 0; ks < top.length && ks < 8; ks++) {
                    topStr.push(top[ks].n + "@" + top[ks].s);
                }
                why.push("no-bubbles-of-" + comps.length + " sizes:" +
                    topStr.join(" "));
            }
            return null;
        }
        var cxs = [], j;
        for (j = 0; j < cells.length; j++) cxs.push(cells[j].cx);
        // Chain tightly: within a column the rectified bubble centers
        // drift only a few px, while neighbouring columns sit ~75px
        // apart and a stray component bridging two columns chains them
        // into one mega-cluster (seen as 40-56 item clusters) that can
        // never reach COLS. Gaps of 15px+ therefore split columns and
        // drop strays; a split column still yields a centre close
        // enough for sampleGrid's 40px snap.
        var clusters = OMR.cluster1d(cxs, 15);
        var kept = [], well = 0;
        for (j = 0; j < clusters.length; j++) {
            if (clusters[j].items.length >= 3) kept.push(clusters[j]);
            if (clusters[j].items.length >= 8) well++;
        }
        // Form B pages pack five column-blocks into the quad the Form A
        // 4x15 lattice expects, so the rectified page exposes more
        // well-populated bubble columns than COLS. Measured on the exam
        // PDF: Form A = 16 columns of 10-15 items, Form B = 17-20
        // columns of 8+ items. Trimming those to COLS would build a
        // wrong lattice and grade garbage, so the layout is reported
        // instead and the sheet is skipped.
        if (well > COLS) {
            if (why) why.push("unsupported-layout:" + well);
            return null;
        }
        var before = kept.length;
        while (kept.length > COLS) {
            var minIdx = 0;
            for (j = 1; j < kept.length; j++) {
                if (kept[j].items.length < kept[minIdx].items.length) minIdx = j;
            }
            kept.splice(minIdx, 1);
        }
        if (kept.length < COLS) {
            if (why) {
                var cinfo = [], cj;
                for (cj = 0; cj < clusters.length; cj++) {
                    cinfo.push(clusters[cj].items.length + "@" +
                        Math.round(clusters[cj].center));
                }
                var cxsS = [];
                for (cj = 0; cj < cxs.length && cj < 400; cj++) {
                    cxsS.push(Math.round(cxs[cj]));
                }
                cxsS.sort(function (p, q) { return p - q; });
                why.push("cells:" + cells.length + " clusters:" + clusters.length +
                    " kept:" + before + " cl:[" + cinfo.join(" ") +
                    "] cx:" + cxsS.join(","));
            }
            return null;
        }
        var colX = [];
        for (j = 0; j < kept.length; j++) colX.push(kept[j].center);
        return { colX: colX, cells: cells, threshold: thr };
    }

    // Fill ratio of every cell (15 rows x 16 columns), sampling at the
    // nearest detected bubble when one sits within 40px of the lattice.
    function sampleGrid(rect, colX, rowY, cells, thr, dbg) {
        var ratios = [], r, c;
        if (dbg) { dbg.snap = []; dbg.cells = cells; }
        for (r = 0; r < ROWS; r++) {
            for (c = 0; c < COLS; c++) {
                var x = colX[c], y = rowY[r];
                var best = null, bestD = 40 * 40, i;
                for (i = 0; i < cells.length; i++) {
                    var dx = cells[i].cx - x, dy = cells[i].cy - y;
                    var d2 = dx * dx + dy * dy;
                    if (d2 <= bestD) { bestD = d2; best = cells[i]; }
                }
                if (best) { x = best.cx; y = best.cy; }
                if (dbg && c === 0) dbg.snap.push(Math.round(y));
                ratios.push(OMR.sampleRatio(rect, x, y, 15, thr));
            }
        }
        return ratios;
    }

    // Split ratios into blank / shaded with Otsu (floored at 0.35), then
    // read each question: 0 shaded = blank, 1 = the letter, 2+ = flagged
    // multi-mark with the strongest bubble recorded as the answer.
    function decodeRatios(ratios) {
        var scaled = new Uint8Array(ratios.length), i, j;
        for (i = 0; i < ratios.length; i++) {
            var v = Math.round(ratios[i] * 255);
            scaled[i] = v < 0 ? 0 : (v > 255 ? 255 : v);
        }
        var t = OMR.otsu(scaled) / 255;
        if (t < 0.35) t = 0.35;
        var answers = emptyAnswers(null), multis = emptyAnswers(false);
        var shadedTotal = 0;
        for (i = 0; i < QCOUNT; i++) {
            var block = (i / ROWS) | 0, row = i % ROWS;
            var base = row * COLS + block * OPTS;
            var shaded = 0, strongest = -1, strongestR = -1;
            for (j = 0; j < OPTS; j++) {
                var ratio = ratios[base + j];
                if (ratio >= t) {
                    shaded++;
                    shadedTotal++;
                    if (ratio > strongestR) { strongestR = ratio; strongest = j; }
                }
            }
            if (shaded === 0) answers[i] = null;
            else answers[i] = LETTERS.charAt(strongest);
            if (shaded > 1) multis[i] = true;
        }
        var warnings = [];
        if (shadedTotal > ratios.length * 0.97) warnings.push("mostly-filled");
        return { answers: answers, multis: multis, threshold: t, warnings: warnings };
    }

    // Bubble row centres in the deskewed image. Only bubble-sized
    // components are kept, so the instruction line, the question digits
    // and the table rules drop out; the rows are the y-bands the
    // surviving components fall into. The window is the ladder grown by
    // two rungs: the table can never sit further out than that, while
    // header graphics far above it stay excluded.
    function bubbleRows(g, pitch, yLo, yHi) {
        var thr = OMR.otsu(g.data);
        var comps = OMR.components(g.data, g.width, g.height, thr);
        var lo = Math.round(pitch * 0.3), hi = Math.round(pitch * 0.95);
        var ys = [], i;
        for (i = 0; i < comps.length; i++) {
            var c = comps[i];
            var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
            if (w < lo || w > hi || h < lo || h > hi) continue;
            if (c.area < 40) continue;
            if (c.cy < yLo || c.cy > yHi) continue;
            ys.push(c.cy);
        }
        ys.sort(function (p, q) { return p - q; });
        var bands = [];
        for (i = 0; i < ys.length; i++) {
            if (bands.length === 0 ||
                ys[i] - bands[bands.length - 1].last > pitch * 0.4) {
                bands.push({ last: ys[i], n: 1, sum: ys[i] });
            } else {
                bands[bands.length - 1].last = ys[i];
                bands[bands.length - 1].n++;
                bands[bands.length - 1].sum += ys[i];
            }
        }
        var out = [];
        for (i = 0; i < bands.length; i++) {
            if (bands[i].n >= 6) out.push(bands[i].sum / bands[i].n);
        }
        return out;
    }

    // Whole-rung offset that puts the ladder's rows onto the sheet's
    // bubble rows, or 0 when they already agree. A ladder can be
    // perfectly even and still be wrong: a long rule above the table
    // chains in as an extra rung and the fit then stops one rung short
    // of the table's own bottom border. Rows built from it are displaced
    // by one, so the first row samples blank paper and the last row
    // falls outside the rectified image. The reading has to be clear
    // before the ladder is touched - an ambiguous one is left alone.
    function ladderRungShift(g, lines, medGap) {
        if (!(medGap > 0)) return 0;
        var n0 = lines.length;
        var bands = bubbleRows(g, medGap,
                               lines[0].y - 2 * medGap,
                               lines[n0 - 1].y + 2 * medGap);
        if (bands.length !== ROWS) return 0;
        var bg = [], i, s;
        for (i = 1; i < bands.length; i++) bg.push(bands[i] - bands[i - 1]);
        bg.sort(function (p, q) { return p - q; });
        var bMed = bg[bg.length >> 1];
        if (!(bMed > 0)) return 0;
        for (i = 0; i < bg.length; i++) {
            if (bg[i] < bMed * 0.6 || bg[i] > bMed * 1.6) return 0;
        }
        var n = lines.length;
        function ladY(idx) {
            if (idx < 0) return lines[0].y + idx * medGap;
            if (idx >= n) return lines[n - 1].y + (idx - n + 1) * medGap;
            return lines[idx].y;
        }
        function score(ofs) {
            var sum = 0, j;
            for (j = 0; j < bands.length; j++) {
                sum += Math.abs(bands[j] -
                    (ladY(j + ofs) + ladY(j + ofs + 1)) / 2);
            }
            return sum / bands.length;
        }
        var zero = score(0), best = 0, bestS = zero;
        var order = [1, -1, 2, -2];
        for (i = 0; i < order.length; i++) {
            s = order[i];
            var sc = score(s);
            if (sc < bestS) { bestS = sc; best = s; }
        }
        if (best === 0) return 0;
        if (bestS + medGap * 0.25 >= zero) return 0;
        if (bestS > medGap * 0.45) return 0;
        return best;
    }

    // Slide the ladder by s whole rungs, keeping ROWS + 1 lines. Rungs
    // that leave the table are dropped; the ones needed to fill back in
    // are refitted on the border they should be sitting on, so their ink
    // extent still feeds the left/right edge fit.
    function shiftLadder(g, lineCut, lines, medGap, s) {
        var out = [], i, ln;
        if (s > 0) {
            for (i = s; i < lines.length; i++) out.push(lines[i]);
            for (i = 1; i <= s; i++) {
                ln = lineFit(g, lineCut,
                             lines[lines.length - 1].y + medGap * i);
                ln.extent = lineExtent(g, lineCut, ln);
                out.push(ln);
            }
        } else {
            for (i = s; i < 0; i++) {
                ln = lineFit(g, lineCut, lines[0].y + medGap * i);
                ln.extent = lineExtent(g, lineCut, ln);
                out.push(ln);
            }
            for (i = 0; i < lines.length + s; i++) out.push(lines[i]);
        }
        return out;
    }

    // Corners of the table quad from the vertical rules. The row borders
    // are thin, light and bowed, so their horizontal extents fragment and
    // drag the quad off the table, while the vertical rules run the whole
    // table height. Deskew straightens the rows but leaves the rules about
    // a degree off vertical, so a column is tested through a small
    // horizontal window and counts as a rule only when one dark run
    // covers most of the band.
    function detectQuad(g, lines, lineCut, dbg) {
        var W = g.width, H = g.height;
        if (!lines || lines.length < 2) {
            if (dbg) dbg.qfail = "lines" + (lines ? lines.length : 0);
            return null;
        }
        var WIN = 6, EXT = 30;
        var topLine = lines[0], botLine = lines[lines.length - 1];
        // A bubble column chains ring -> row border -> ring into one
        // near-continuous run when gaps up to ~15px are bridged (the
        // pdf.js render thickens the ink until those gaps close), which
        // makes cells look like rules. The ring-to-border gap is about
        // 0.3 row pitches, so bridge only a fifth of the row pitch:
        // noise specks in a rule stay joined, cell chains do not.
        var rowPitch = (botLine.y - topLine.y) / (lines.length - 1);
        var BRIDGE = Math.max(6, Math.round(rowPitch * 0.2));
        // Slope of a table border from its (x, y) intersections with the
        // row lines. Fragmented ink only ever shortens a run, so the
        // points scatter to one side: seed the fit from the clean
        // envelope, drop points that sit off it, refit, and keep only the
        // slope - the anchor stays on the leftmost/rightmost ink seen,
        // which can never clip the table. A near-vertical edge on a
        // sheared sheet (rows level, columns leaning ~2.5 degrees) leaves
        // that shear in the rectified image, where neighbouring columns'
        // bubbles drift into each other and chain into mega-clusters.
        function borderSlope(pts, side) {
            if (pts.length < 5) return 0;
            var xs = [], k;
            for (k = 0; k < pts.length; k++) xs.push(pts[k][0]);
            xs.sort(function (p, q) { return p - q; });
            var env = side > 0 ? xs[0] : xs[xs.length - 1];
            var seed = [];
            for (k = 0; k < pts.length; k++) {
                if (side > 0 ? pts[k][0] <= env + 70 : pts[k][0] >= env - 70) {
                    seed.push(pts[k]);
                }
            }
            // Repeated median (Siegel): per point take the median slope
            // to every other point, then the median of those. Border ink
            // fragments so a couple of points start tens of pixels inside
            // the table; a least-squares fit over the band lets two of
            // them flip the sign of the slope, which shears the
            // rectification the wrong way and chains neighbouring
            // columns together. The median tolerates half the points
            // being off the edge.
            var mids = [], i, j, pair;
            for (i = 0; i < seed.length; i++) {
                pair = [];
                for (j = 0; j < seed.length; j++) {
                    if (i === j || seed[j][1] === seed[i][1]) continue;
                    pair.push((seed[j][0] - seed[i][0]) /
                              (seed[j][1] - seed[i][1]));
                }
                if (pair.length < 4) continue;
                pair.sort(function (p, q) { return p - q; });
                mids.push(pair[pair.length >> 1]);
            }
            if (mids.length < 5) return 0;
            mids.sort(function (p, q) { return p - q; });
            var a = mids[mids.length >> 1];
            if (Math.abs(a) > 0.15) return 0;
            var bs = [];
            for (i = 0; i < seed.length; i++) bs.push(seed[i][0] - a * seed[i][1]);
            bs.sort(function (p, q) { return p - q; });
            var b = bs[bs.length >> 1];
            var inn = 0;
            for (i = 0; i < seed.length; i++) {
                if (Math.abs(seed[i][0] - (a * seed[i][1] + b)) <= 15) inn++;
            }
            return inn >= 5 ? a : 0;
        }
        // Slope of the same border read straight from the ink instead of
        // from the row-line runs. lineExtent walks the printed rule, so
        // wherever that chain breaks its run stops inboard and the fit
        // tilts right across the table (p14/p32 reached 0.06/0.11 while
        // the real border is near vertical, which sheared the rectified
        // image until neighbouring columns merged). The border ink is
        // still dark where it crosses each row line, so take the
        // outermost run of three dark columns within +/-7 of every line
        // and repeated-median those points. Searches start inboard of
        // the page margin so edge shadows cannot pose as the border,
        // and a read that finds the border on too few rows, or whose
        // points do not agree on one line, returns null so the caller
        // keeps the extent-based slope.
        function bandSlope(lns, side) {
            var pts = [], li, x, o, xa, ya, dy, yy, dark;
            var i, j, pair, mids, a, bs, b, inn;
            for (li = 0; li < lns.length; li++) {
                for (x = side > 0 ? 15 : W - 16;
                     side > 0 ? x <= W - 16 : x >= 15;
                     x += side > 0 ? 1 : -1) {
                    dark = true;
                    for (o = 0; o < 3 && dark; o++) {
                        xa = side > 0 ? x + o : x - o;
                        ya = Math.round(lns[li].y +
                                        lns[li].tan * (xa - W / 2));
                        dark = false;
                        for (dy = -7; dy <= 7; dy++) {
                            yy = ya + dy;
                            if (yy >= 0 && yy < g.height &&
                                g.data[yy * g.width + xa] <= lineCut) {
                                dark = true;
                                break;
                            }
                        }
                    }
                    if (dark) { pts.push([x, lns[li].y]); break; }
                }
            }
            if (pts.length < 14) return null;
            // Repeated median, as in borderSlope: a few stray marks
            // beside the table must not tip the line.
            mids = [];
            for (i = 0; i < pts.length; i++) {
                pair = [];
                for (j = 0; j < pts.length; j++) {
                    if (i === j || pts[j][1] === pts[i][1]) continue;
                    pair.push((pts[j][0] - pts[i][0]) /
                              (pts[j][1] - pts[i][1]));
                }
                if (pair.length < 4) continue;
                pair.sort(function (p, q) { return p - q; });
                mids.push(pair[pair.length >> 1]);
            }
            if (!mids || mids.length < 5) return null;
            mids.sort(function (p, q) { return p - q; });
            a = mids[mids.length >> 1];
            if (Math.abs(a) > 0.15) return null;
            bs = [];
            for (i = 0; i < pts.length; i++) bs.push(pts[i][0] - a * pts[i][1]);
            bs.sort(function (p, q) { return p - q; });
            b = bs[bs.length >> 1];
            inn = 0;
            for (i = 0; i < pts.length; i++) {
                if (Math.abs(pts[i][0] - (a * pts[i][1] + b)) <= 8) inn++;
            }
            return inn >= 12 ? a : null;
        }
        // Corner where a border edge x = s*(y - y0) + x0 crosses a row
        // line y = ly + lt*(x - W/2). With s = 0 this is the plain
        // vertical edge at x0.
        function edgeCross(x0, y0, s, line) {
            var x = (s * (line.y - line.tan * W / 2 - y0) + x0) /
                    (1 - s * line.tan);
            return { cx: x, cy: line.y + line.tan * (x - W / 2) };
        }
        // The ladder of ROWS + 1 evenly spaced lines IS the table's row
        // borders: quad top/bottom come straight from the first and last
        // (with their own slope), and left/right from the widest span the
        // border ink covers. This runs before the vertical-rule search
        // because that search can come up empty or cover only part of the
        // table (shadowed/tilted pages), and a partial quad stretches the
        // rectification until the bubbles fall outside their size window.
        // An uneven ladder means one rung is not a border (a header or
        // footer rule), so the vertical-rule path below takes over.
        if (lines.length === ROWS + 1) {
            var gaps = [], li, extL = -1, extR = -1;
            var ptsL = [], ptsR = [], ancL = null, ancR = null;
            for (li = 1; li < lines.length; li++) {
                gaps.push(lines[li].y - lines[li - 1].y);
            }
            gaps.sort(function (p, q) { return p - q; });
            var medGap = gaps[gaps.length >> 1], even = true;
            for (li = 0; li < gaps.length; li++) {
                if (gaps[li] < medGap * 0.5 || gaps[li] > medGap * 1.6) {
                    even = false;
                    break;
                }
            }
            // An even ladder can still start on the wrong rung: a long
            // rule above the table chains in as an extra rung, the ladder
            // then stops one rung short of the table's own bottom border,
            // and every quad row lands one row off the bubbles. Slide the
            // ladder by whole rungs onto the bubble rows before its
            // extents are read; a reading that is not clearly better is
            // left untouched.
            if (even) {
                var sh = ladderRungShift(g, lines, medGap);
                if (sh) {
                    lines = shiftLadder(g, lineCut, lines, medGap, sh);
                    topLine = lines[0];
                    botLine = lines[lines.length - 1];
                    if (dbg) dbg.ladderShift = sh;
                }
            }
            for (li = 0; li < lines.length; li++) {
                if (lines[li].extent) {
                    var lx = lines[li].extent.x0;
                    var rx = lines[li].extent.x1;
                    var ly = lines[li].y + lines[li].tan * (lx - W / 2);
                    var ry = lines[li].y + lines[li].tan * (rx - W / 2);
                    ptsL.push([lx, ly]);
                    ptsR.push([rx, ry]);
                    if (extL < 0 || lx < extL) { extL = lx; ancL = [lx, ly]; }
                    if (rx > extR) { extR = rx; ancR = [rx, ry]; }
                }
            }
            if (even && extL >= 0 && extR - extL >= W * 0.4) {
                var sL = borderSlope(ptsL, 1), sR = borderSlope(ptsR, -1);
                // The extent runs break where the printed rule fades,
                // so their fit can tilt across the table; when the
                // direct ink reading is reliable it overrides.
                var bL = bandSlope(lines, 1), bR = bandSlope(lines, -1);
                if (bL !== null) sL = bL;
                if (bR !== null) sR = bR;
                if (dbg) {
                    dbg.ladder = "even";
                    dbg.ledge = sL;
                    dbg.redge = sR;
                    dbg.bandL = bL;
                    dbg.bandR = bR;
                    dbg.ptsR = [];
                    for (li = 0; li < ptsR.length; li++) {
                        dbg.ptsR.push(Math.round(ptsR[li][0]) + "@" +
                                      Math.round(ptsR[li][1]));
                    }
                    dbg.ptsL = [];
                    for (li = 0; li < ptsL.length; li++) {
                        dbg.ptsL.push(Math.round(ptsL[li][0]) + "@" +
                                      Math.round(ptsL[li][1]));
                    }
                    dbg.ancR = ancR ? Math.round(ancR[0]) + "@" +
                            Math.round(ancR[1]) : "";
                    dbg.ancL = ancL ? Math.round(ancL[0]) + "@" +
                            Math.round(ancL[1]) : "";
                }
                return [
                    edgeCross(ancL[0], ancL[1], sL, topLine),
                    edgeCross(ancR[0], ancR[1], sR, topLine),
                    edgeCross(ancR[0], ancR[1], sR, botLine),
                    edgeCross(ancL[0], ancL[1], sL, botLine)
                ];
            }
            if (dbg) dbg.ladder = even ? "no-extent" : "uneven";
        }
        var bandTop = new Int32Array(W), bandBot = new Int32Array(W);
        var x, y, i;
        for (x = 0; x < W; x++) {
            // reach past the chain lines so a table edge sitting just
            // outside them is still sampled; the longest run below then
            // ignores any stray line crossing the wider band
            bandTop[x] = Math.max(0, Math.round(
                topLine.y + topLine.tan * (x - W / 2) - EXT));
            bandBot[x] = Math.min(H - 1, Math.round(
                botLine.y + botLine.tan * (x - W / 2) + EXT));
        }
        var yMin = H, yMax = -1;
        for (x = 0; x < W; x++) {
            if (bandTop[x] < yMin) yMin = bandTop[x];
            if (bandBot[x] > yMax) yMax = bandBot[x];
        }
        var bh = yMax - yMin + 1;
        if (bh < 40) { if (dbg) dbg.qfail = "bh" + bh; return null; }
        // Windowed darkness: a rule left a degree off vertical by the
        // deskew still lights up a column once everything within WIN
        // pixels is considered.
        var flags = new Uint8Array(bh * W);
        var row = new Uint8Array(W);
        var cnt, cx;
        for (y = yMin; y <= yMax; y++) {
            var base = (y - yMin) * W;
            for (x = 0; x < W; x++) {
                row[x] = (y >= bandTop[x] && y <= bandBot[x] &&
                          g.data[y * W + x] <= lineCut) ? 1 : 0;
            }
            cnt = 0;
            for (x = 0; x < W + WIN; x++) {
                if (x < W) cnt += row[x];
                if (x - 2 * WIN - 1 >= 0) cnt -= row[x - 2 * WIN - 1];
                cx = x - WIN;
                if (cx >= 0 && cx < W) flags[base + cx] = cnt > 0 ? 1 : 0;
            }
        }
        // A column qualifies when one dark run (short gaps bridged)
        // covers 60% of its band: rules run the whole table while
        // digits, bubble rings and row borders break into single-row
        // segments once the bridge stops chaining them.
        var on = [];
        var vcov = dbg ? [] : null;
        for (x = 0; x < W; x++) {
            var t0 = bandTop[x], b0 = bandBot[x];
            var need = Math.ceil((b0 - t0 + 1) * 0.6);
            var best = 0, run = 0, gap = 0, st = -1;
            for (y = yMin; y <= yMax; y++) {
                var f = (y >= t0 && y <= b0) ? flags[(y - yMin) * W + x] : 0;
                if (f) {
                    if (st < 0) st = y;
                    run = y - st + 1;
                    gap = 0;
                } else if (st >= 0) {
                    gap++;
                    if (gap > BRIDGE) {
                        if (run > best) best = run;
                        st = -1; run = 0; gap = 0;
                    }
                }
            }
            if (st >= 0 && run > best) best = run;
            if (vcov) vcov.push(Math.round(1000 * best / (b0 - t0 + 1)) / 10);
            on.push(best >= need ? 1 : 0);
        }
        // adjacent columns merge into one rule, short printing breaks
        // included
        var groups = [], start = -1, off = 0;
        for (x = 0; x <= W; x++) {
            if (x < W && on[x]) {
                if (start < 0) start = x;
                off = 0;
            } else if (start >= 0) {
                off++;
                if (off > 6) {
                    groups.push({ x0: start, x1: x - off });
                    start = -1;
                    off = 0;
                }
            }
        }
        if (start >= 0) groups.push({ x0: start, x1: W - 1 - off });
        if (dbg) {
            var von = 0;
            for (i = 0; i < on.length; i++) von += on[i];
            dbg.von = von;
            if (vcov) dbg.vcov = vcov;
            dbg.vgroups = [];
            for (i = 0; i < groups.length; i++) {
                dbg.vgroups.push(groups[i].x0 + "-" + groups[i].x1);
            }
        }
        if (groups.length < 3) {
            if (dbg) dbg.qfail = "groups" + groups.length;
            return null;
        }
        // Rules sit on a near-even pitch; a gap much wider than that
        // pitch separates a stray dark band from the table itself. The
        // factor leaves room for the pitch to vary with scan perspective.
        var centers = [], pitches = [], sorted = [];
        for (i = 0; i < groups.length; i++) {
            centers.push((groups[i].x0 + groups[i].x1) / 2);
        }
        for (i = 1; i < centers.length; i++) {
            pitches.push(centers[i] - centers[i - 1]);
        }
        for (i = 0; i < pitches.length; i++) sorted.push(pitches[i]);
        sorted.sort(function (a, b) { return a - b; });
        var pitch = sorted.length ? sorted[sorted.length >> 1] : 0;
        var gapMax = Math.max(40, Math.round(pitch * 1.7));
        var clusters = [], cl = [groups[0]];
        for (i = 1; i < groups.length; i++) {
            if (centers[i] - centers[i - 1] <= gapMax) cl.push(groups[i]);
            else { clusters.push(cl); cl = [groups[i]]; }
        }
        clusters.push(cl);
        // the table carries by far the most rules; a tie goes to the
        // widest run so an edge-on stray never wins
        var pick = clusters[0];
        for (i = 1; i < clusters.length; i++) {
            var a = clusters[i], b = pick;
            if (a.length > b.length ||
                (a.length === b.length &&
                 a[a.length - 1].x1 - a[0].x0 >
                 b[b.length - 1].x1 - b[0].x0)) {
                pick = a;
            }
        }
        var left = pick[0].x0, right = pick[pick.length - 1].x1;
        if (dbg) dbg.vpick = pick.length + "/" + clusters.length;
        if (right - left < W * 0.4) {
            if (dbg) dbg.qfail = "span" + (right - left);
            return null;
        }
        // top/bottom per rule from the start and end of each column's
        // longest dark run, so header text sitting inside the extended
        // band cannot drag an edge; the median across the rule's columns
        // absorbs a speck, and a least-squares fit across the rules
        // absorbs one clipped rule
        var reps = [], tops = [], bots = [];
        for (i = 0; i < pick.length; i++) {
            var starts = [], ends = [];
            for (x = pick[i].x0; x <= pick[i].x1; x++) {
                var t0 = bandTop[x], b0 = bandBot[x];
                var bRun = 0, bGap = 0, rSt = -1;
                var sSt = -1, sEn = -1, sRun = 0, gap = 0;
                for (y = yMin; y <= yMax; y++) {
                    var f = (y >= t0 && y <= b0) ? flags[(y - yMin) * W + x] : 0;
                    if (f) {
                        if (rSt < 0) rSt = y;
                        bRun = y - rSt + 1;
                        bGap = 0;
                    } else if (rSt >= 0) {
                        bGap++;
                        if (bGap > BRIDGE) {
                            if (bRun > sRun) {
                                sRun = bRun; sSt = rSt; sEn = y - bGap;
                            }
                            rSt = -1; bRun = 0; bGap = 0;
                        }
                    }
                }
                if (rSt >= 0 && bRun > sRun) { sRun = bRun; sSt = rSt; sEn = b0; }
                if (sSt >= 0) { starts.push(sSt); ends.push(sEn); }
            }
            if (starts.length === 0) continue;
            starts.sort(function (p, q) { return p - q; });
            ends.sort(function (p, q) { return p - q; });
            reps.push((pick[i].x0 + pick[i].x1) / 2);
            tops.push(starts[starts.length >> 1]);
            bots.push(ends[ends.length >> 1]);
        }
        if (dbg) {
            dbg.reps = reps.join(",");
            dbg.tops = tops.join(",");
            dbg.bots = bots.join(",");
        }
        if (reps.length < 2) {
            if (dbg) dbg.qfail = "reps" + reps.length;
            return null;
        }
        function fit(ys) {
            var n = ys.length, sx = 0, sy = 0, sxx = 0, sxy = 0, k;
            for (k = 0; k < n; k++) {
                sx += reps[k];
                sy += ys[k];
                sxx += reps[k] * reps[k];
                sxy += reps[k] * ys[k];
            }
            var den = n * sxx - sx * sx;
            var slope = den !== 0 ? (n * sxy - sx * sy) / den : 0;
            var base = (sy - slope * sx) / n;
            return function (px) { return slope * px + base; };
        }
        var topFit = fit(tops), botFit = fit(bots);
        return [{ cx: left, cy: topFit(left) }, { cx: right, cy: topFit(right) },
                { cx: right, cy: botFit(right) }, { cx: left, cy: botFit(left) }];
    }

    /* ----------------------------- scan ---------------------------------- */

    function failScan(angle, warnings, err) {
        var out = { ok: false, angle: angle || 0, answers: emptyAnswers(null),
                    multis: emptyAnswers(false), threshold: 0, warnings: warnings };
        if (err) out.error = String(err && err.message ? err.message : err);
        return out;
    }

    function downscale(img) {
        var scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        if (scale >= 1) return img;
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var full = document.createElement("canvas");
        full.width = img.width;
        full.height = img.height;
        var fctx = full.getContext("2d");
        var data = fctx.createImageData(img.width, img.height);
        data.data.set(img.data);
        fctx.putImageData(data, 0, 0);
        var cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        var ctx = cv.getContext("2d");
        ctx.drawImage(full, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h);
    }

    // Full pipeline on one photo: deskew -> table lines -> rectify ->
    // lattice -> fill ratios -> 60 answers. Any thrown error surfaces as
    // a scan-error result so a bad photo never breaks the batch.
    function scan(img, dbg) {
        var theta = 0;
        try {
            if (!img || !img.data || !img.width || !img.height) {
                return failScan(0, ["scan-error"]);
            }
            if (typeof OMR === "undefined") {
                return failScan(0, ["scan-error"]);
            }
            var src = downscale(img);
            var g = OMR.toGray(src);
            theta = findAngle(g);
            var gR = rotateImage(g, theta);
            var cutoff = OMR.otsu(gR.data);
            // Otsu splits paper from solid ink, but the printed grid rules
            // are 1px thin and land on the paper side of that split, so
            // every grid stage gets its own, more permissive threshold.
            // Bubble fill sampling keeps the strict Otsu value.
            var lineCut = cutoff + Math.round((255 - cutoff) * 0.4);
            if (lineCut > 235) lineCut = 235;
            var pk = extractPeaks(rowHistogram(gR, lineCut));
            var ladderDbg = dbg ? [] : null;
            var chain = chainLines(pk.peaks, ROWS, gR, lineCut, ladderDbg);
            if (dbg) {
                dbg.peaks = [];
                for (var p = 0; p < pk.peaks.length; p++) {
                    dbg.peaks.push(pk.peaks[p].y + ":" + Math.round(pk.peaks[p].v));
                }
                dbg.ladders = ladderDbg;
                dbg.cutoff = cutoff;
                dbg.lineCut = lineCut;
            }
            if (!chain) return failScan(theta, ["grid-not-found"], "stage:chain");
            if (dbg) {
                dbg.chain = [];
                for (var c = 0; c < chain.length; c++) {
                    dbg.chain.push(Math.round(chain[c].y) +
                        (chain[c].matched ? "" : "?"));
                }
            }
            var warnings = [];
            if (countMatched(chain) < ROWS + 1) warnings.push("row-count-mismatch");
            var lines = [], i;
            for (i = 0; i < chain.length; i++) {
                var ln = lineFit(gR, lineCut, chain[i].y);
                ln.extent = lineExtent(gR, lineCut, ln);
                lines.push(ln);
            }
            if (dbg) {
                dbg.lines = [];
                for (i = 0; i < lines.length; i++) {
                    dbg.lines.push(Math.round(lines[i].y) + "/" +
                        lines[i].tan.toFixed(3) + ":" +
                        (lines[i].extent
                            ? lines[i].extent.x0 + "-" + lines[i].extent.x1
                            : "none"));
                }
            }
            var corners = detectQuad(gR, lines, lineCut, dbg);
            if (dbg && corners) {
                dbg.corners = [];
                for (var q = 0; q < corners.length; q++) {
                    dbg.corners.push(Math.round(corners[q].cx) + "," +
                        Math.round(corners[q].cy));
                }
            }
            if (!corners) return failScan(theta, ["grid-not-found"], "stage:quad");
            var rect = OMR.rectify(gR, corners, CANON_W, CANON_H, 0);
            if (!rect) return failScan(theta, ["grid-not-found"], "stage:rectify");
            var rowY = latticeRows();
            if (!rowY) return failScan(theta, ["grid-not-found"], "stage:rows");
            var colsWhy = [];
            var cols = latticeCols(rect, colsWhy);
            if (!cols) {
                var whyTxt = colsWhy.join(",");
                if (whyTxt.indexOf("unsupported-layout") >= 0) {
                    // Not a failure: the page is a different OMR form.
                    // It is surfaced as its own status so the card can
                    // say so instead of showing a wrong-looking score.
                    return { ok: false, unsupported: true, angle: theta,
                             answers: emptyAnswers(null),
                             multis: emptyAnswers(false), threshold: 0,
                             warnings: ["unsupported-layout"] };
                }
                return failScan(theta, ["grid-not-found"],
                    "stage:cols(" + whyTxt + ")");
            }
            var ratios = sampleGrid(rect, cols.colX, rowY, cols.cells,
                                    cols.threshold, dbg);
            if (dbg) {
                dbg.rowY = rowY.map(function (v) { return Math.round(v); });
                dbg.colX = cols.colX.map(function (v) { return Math.round(v); });
                dbg.ratios = ratios.map(function (v) { return Math.round(v * 100) / 100; });
            }
            var decoded = decodeRatios(ratios);
            if (dbg) dbg.threshold = decoded.threshold;
            warnings = warnings.concat(decoded.warnings);
            return { ok: true, angle: theta, answers: decoded.answers,
                     multis: decoded.multis, threshold: decoded.threshold,
                     warnings: warnings };
        } catch (e) {
            return failScan(theta, ["scan-error"], e);
        }
    }

    /* --------------------------- storage --------------------------------- */

    function loadKeyText() {
        try { return localStorage.getItem(KEY_STORE) || ""; } catch (e) { return ""; }
    }

    function saveKeyText(text) {
        try { localStorage.setItem(KEY_STORE, String(text || "")); } catch (e) {}
    }

    function loadMarks() {
        try {
            var v = parseFloat(localStorage.getItem(MARKS_STORE));
            return isFinite(v) && v > 0 ? v : 0.5;
        } catch (e) { return 0.5; }
    }

    function saveMarks(v) {
        try { localStorage.setItem(MARKS_STORE, String(v)); } catch (e) {}
    }

    // Sheet metadata only (rolls, answers, warnings) - photos are never
    // written to storage, so a reload keeps the results but drops images.
    function loadSheets() {
        try {
            var raw = JSON.parse(localStorage.getItem(SHEETS_STORE) || "[]");
            return raw && raw.length ? raw : [];
        } catch (e) { return []; }
    }

    function saveSheets(sheets) {
        try {
            localStorage.setItem(SHEETS_STORE, JSON.stringify(sheets));
        } catch (e) {}
    }

    /* ------------------------ saved paper key ---------------------------- */

    // A key may only come from a paper the signed-in teacher owns: the
    // session lives in localStorage on this origin, papers saved before
    // owners existed carry no ownerId and stay usable by everyone, and
    // the principal sees the whole school. Without a session (this page
    // opened directly, tests) nothing is restricted.
    function examKeyAllowed(e) {
        var raw = null;
        try { raw = localStorage.getItem("learningHub_user"); } catch (err) { raw = null; }
        var parsed = null;
        if (raw) { try { parsed = JSON.parse(raw); } catch (err2) { parsed = null; } }
        var me = parsed && parsed.user ? parsed.user : null;
        if (!me || me.role === "principal") return true;
        if (!e || !e.ownerId) return true;
        return e.ownerId === me.id;
    }

    function pickExamKey(exams) {
        var best = null, i;
        for (i = 0; i < exams.length; i++) {
            var e = exams[i];
            if (!e || !e.versions || !e.versions.length) continue;
            if (!examKeyAllowed(e)) continue;
            if (!best || String(e.createdAt || "") > String(best.createdAt || "")) best = e;
        }
        if (!best) return null;
        var qs = best.versions[0].questions || [];
        var key = emptyAnswers(""), n = 0;
        for (i = 0; i < QCOUNT && i < qs.length; i++) {
            var letter = normLetter(qs[i] && qs[i].answer, qs[i] && qs[i].options);
            key[i] = letter;
            if (letter) n++;
        }
        return { title: best.title || "", key: key, count: n };
    }

    // Reads the newest saved paper out of the Learning Hub IndexedDB
    // (same origin as this page). Aborts instead of creating the database
    // when it does not exist yet.
    function keyFromExam(cb) {
        var req;
        try {
            req = indexedDB.open(DB_NAME);
        } catch (e) {
            cb(e);
            return;
        }
        req.onupgradeneeded = function (ev) {
            var tx = ev.target.transaction;
            if (tx) tx.abort();
        };
        req.onerror = function () {
            cb(new Error("No saved paper database on this origin."));
        };
        req.onsuccess = function (ev) {
            var d = ev.target.result;
            var all = [];
            var tx;
            try {
                tx = d.transaction("exams", "readonly");
                var cur = tx.objectStore("exams").openCursor();
                cur.onsuccess = function (e) {
                    var c = e.target.result;
                    if (c) { all.push(c.value); c.continue(); }
                };
            } catch (e2) {
                d.close();
                cb(e2);
                return;
            }
            tx.oncomplete = function () {
                d.close();
                var picked = pickExamKey(all);
                if (!picked) cb(new Error("No saved paper found on this origin."));
                else cb(null, picked);
            };
            tx.onerror = function () {
                d.close();
                cb(new Error("Saved papers could not be read."));
            };
        };
    }

    /* ------------------------------ pdf ---------------------------------- */

    var pdfState = 0;   // 0 idle, 1 loading, 2 ready, 3 failed
    var pdfCbs = [];

    function pdfFlush() {
        var ok = pdfState === 2;
        var cbs = pdfCbs;
        pdfCbs = [];
        for (var i = 0; i < cbs.length; i++) cbs[i](ok);
    }

    // Same lazy CDN pattern as the app's Offline Exam tab: photos keep
    // working when the CDN is unreachable; PDFs report a clear skip.
    function ensurePdf(cb) {
        if (typeof pdfjsLib !== "undefined") { cb(true); return; }
        if (pdfState === 3) { cb(false); return; }
        pdfCbs.push(cb);
        if (pdfState === 1) return;
        pdfState = 1;
        var s = document.createElement("script");
        s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        s.onload = function () {
            if (typeof pdfjsLib !== "undefined") {
                pdfjsLib.GlobalWorkerOptions.workerSrc =
                    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
                pdfState = 2;
            } else {
                pdfState = 3;
            }
            pdfFlush();
        };
        s.onerror = function () { pdfState = 3; pdfFlush(); };
        document.head.appendChild(s);
        setTimeout(function () { if (pdfState === 1) { pdfState = 3; pdfFlush(); } }, 15000);
    }

    // Extract text from every page of a key PDF and parse it into a key.
    function keyFromPdf(file, cb) {
        ensurePdf(function (ok) {
            if (!ok) { cb(new Error("PDF support could not load (offline?).")); return; }
            var reader = new FileReader();
            reader.onerror = function () { cb(new Error("Could not read " + file.name + ".")); };
            reader.onload = function (e) {
                var data = new Uint8Array(e.target.result);
                pdfjsLib.getDocument({ data: data }).promise.then(function (pdf) {
                    var texts = [], pageNo = 0;
                    var nextPage = function () {
                        pageNo++;
                        if (pageNo > pdf.numPages) {
                            var parsed = parseKey(texts.join(" "));
                            cb(null, { text: texts.join(" "), parsed: parsed });
                            return;
                        }
                        pdf.getPage(pageNo).then(function (page) {
                            page.getTextContent().then(function (tc) {
                                for (var i = 0; i < tc.items.length; i++) {
                                    if (tc.items[i].str) texts.push(tc.items[i].str);
                                }
                                nextPage();
                            })["catch"](function (err) { cb(err); });
                        })["catch"](function (err) { cb(err); });
                    };
                    nextPage();
                })["catch"](function (err) { cb(err); });
            };
            reader.readAsArrayBuffer(file);
        });
    }

    // Render every page of a sheet PDF as canvas sheets (page label kept
    // in the file name so one PDF can hold many students).
    function pdfToSheets(file, cb) {
        ensurePdf(function (ok) {
            if (!ok) { cb(new Error("PDF support could not load (offline?).")); return; }
            var reader = new FileReader();
            reader.onerror = function () { cb(new Error("Could not read " + file.name + ".")); };
            reader.onload = function (e) {
                var data = new Uint8Array(e.target.result);
                pdfjsLib.getDocument({ data: data }).promise.then(function (pdf) {
                    var out = [], pageNo = 0;
                    var nextPage = function () {
                        pageNo++;
                        if (pageNo > pdf.numPages) { cb(null, out); return; }
                        pdf.getPage(pageNo).then(function (page) {
                            var vp1 = page.getViewport({ scale: 1 });
                            // render at ~MAX_SIDE even when the page is
                            // smaller (A4 is only 595x842pt): scan() needs
                            // pixels at sheet resolution to see the grid
                            var scale = MAX_SIDE / Math.max(vp1.width, vp1.height);
                            var vp = page.getViewport({ scale: scale });
                            var cv = document.createElement("canvas");
                            cv.width = Math.max(1, Math.round(vp.width));
                            cv.height = Math.max(1, Math.round(vp.height));
                            var ctx = cv.getContext("2d");
                            ctx.fillStyle = "#fff";
                            ctx.fillRect(0, 0, cv.width, cv.height);
                            // "print" intent schedules render chunks with
                            // timers instead of requestAnimationFrame:
                            // Chrome suspends rAF while the window is
                            // minimized or the tab is hidden, which would
                            // freeze a multi-page scan mid-run. The vector
                            // output for these sheets is identical.
                            page.render({ canvasContext: ctx, viewport: vp, intent: "print" }).promise.then(function () {
                                out.push({ name: file.name + " p" + pageNo, canvas: cv });
                                nextPage();
                            })["catch"](function (err) { cb(err); });
                        })["catch"](function (err) { cb(err); });
                    };
                    nextPage();
                })["catch"](function (err) { cb(err); });
            };
            reader.readAsArrayBuffer(file);
        });
    }

    /* ------------------------------ csv ---------------------------------- */

    function csvEscape(v) {
        v = String(v === undefined || v === null ? "" : v);
        if (v.indexOf("\"") >= 0 || v.indexOf(",") >= 0 ||
            v.indexOf("\n") >= 0 || v.indexOf("\r") >= 0) {
            return "\"" + v.replace(/"/g, "\"\"") + "\"";
        }
        return v;
    }

    // One UTF-8 BOM CSV: a summary block, then a per-question block.
    function buildCsv(sheets, key, marksPerQ) {
        var lines = [], i, q;
        lines.push("roll,file,correct,wrong,blank,marks,total,percent,warnings");
        var graded = [];
        for (i = 0; i < sheets.length; i++) {
            var s = sheets[i];
            if (isUnsupported(s)) {
                // Numeric cells stay empty: an unreadable layout must not
                // appear as a zero score in a spreadsheet.
                lines.push([csvEscape(s.roll), csvEscape(s.fileName),
                            "", "", "", "", "", "",
                            csvEscape((s.warnings || []).join(";"))].join(","));
                continue;
            }
            var g = gradeSheet(key, s.answers, marksPerQ, s.multis);
            graded.push({ roll: s.roll, answers: s.answers, grade: g });
            lines.push([csvEscape(s.roll), csvEscape(s.fileName), g.correct, g.wrong,
                        g.blank, g.marks, g.total, g.percent,
                        csvEscape((s.warnings || []).join(";"))].join(","));
        }
        lines.push("");
        lines.push("question,correct,wrong,blank,accuracy%");
        var stats = questionStats(graded);
        for (q = 0; q < stats.length; q++) {
            lines.push([stats[q].q, stats[q].correct, stats[q].wrong, stats[q].blank,
                        stats[q].accuracy].join(","));
        }
        return "\uFEFF" + lines.join("\r\n");
    }

    function downloadCsv(sheets, key, marksPerQ) {
        var text = buildCsv(sheets, key, marksPerQ);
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
    }

    /* ------------------------------ ui ----------------------------------- */

    var state = { key: emptyAnswers(""), keyText: "", marksPerQ: 0.5, sheets: [] };
    var sheetSeq = 0;

    function $(id) { return document.getElementById(id); }

    var WARN_LABELS = {
        "grid-not-found": "grid not found - fill manually",
        "row-count-mismatch": "one row line missing",
        "mostly-filled": "almost all bubbles shaded",
        "unsupported-layout": "unsupported layout - not graded",
        "scan-error": "scan error - fill manually"
    };

    function esc(s) {
        return String(s === undefined || s === null ? "" : s)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function status(id, msg, ok) {
        var el = $(id);
        if (!el) return;
        el.textContent = msg;
        el.className = "oc-status " + (ok ? "ok" : "bad");
    }

    function gradeAll() {
        for (var i = 0; i < state.sheets.length; i++) {
            var s = state.sheets[i];
            s.grade = isUnsupported(s) ? null
                : gradeSheet(state.key, s.answers, state.marksPerQ, s.multis);
        }
    }

    function renderKeyChips() {
        var el = $("ocKeyChips");
        if (!el) return;
        var h = [], q;
        for (q = 0; q < QCOUNT; q++) {
            h.push('<span class="oc-kchip' + (state.key[q] ? "" : " empty") +
                '" title="Q' + (q + 1) + '">' + (state.key[q] || "-") + "</span>");
        }
        el.innerHTML = h.join("");
    }

    function chipHtml(sheet, q, g) {
        var given = sheet.answers[q];
        var st = g.perQ[q].status;
        var cls = "oc-chip";
        if (st === "correct") cls += " ok";
        else if (st === "wrong") cls += " bad";
        else if (st === "blank") cls += " blank";
        else cls += " nokey";
        if (sheet.multis && sheet.multis[q]) cls += " multi";
        if (sheet.editedQ && sheet.editedQ.indexOf(q) >= 0) cls += " edited";
        var tip = "Q" + (q + 1) + ": read " + (given || "blank") +
            ", key " + (g.perQ[q].expected || "n/a");
        if (sheet.multis && sheet.multis[q]) {
            tip += " - more than one bubble marked: zero marks";
        }
        tip += " - click to change";
        return '<button class="' + cls + '" data-q="' + q + '" title="' +
            esc(tip) + '">' + (given || "&ndash;") + "</button>";
    }

    function scoreHtml(sheet) {
        if (isUnsupported(sheet)) {
            return "<strong>not graded</strong> &middot; unsupported layout";
        }
        var g = sheet.grade;
        if (!g) return "<strong>-</strong>";
        var bits = ["<strong>" + g.correct + "/" + g.keyed + "</strong>",
                    g.percent + "%",
                    g.marks + "/" + g.total + " marks"];
        if (sheet.angle) bits.push("&theta; " + sheet.angle + "&deg;");
        return bits.join(" &middot; ");
    }

    function warnHtml(sheet) {
        var w = sheet.warnings || [], h = [], i;
        for (i = 0; i < w.length; i++) {
            h.push('<span class="oc-warn" title="' + esc(w[i]) + '">' +
                esc(WARN_LABELS[w[i]] || w[i]) + "</span>");
        }
        return h.join("");
    }

    function renderSheets() {
        var el = $("ocSheets");
        if (!el) return;
        if (state.sheets.length === 0) {
            el.innerHTML = '<div class="oc-empty">No sheets yet. Upload photos or a ' +
                'PDF of the filled OMR sheets above.</div>';
            return;
        }
        var h = [], i, q, b, r;
        for (i = 0; i < state.sheets.length; i++) {
            var s = state.sheets[i];
            var g = s.grade;
            h.push('<div class="oc-card" data-id="' + esc(s.id) + '">');
            h.push('<div class="oc-thumb">');
            if (s.thumb) {
                h.push('<img src="' + s.thumb + '" alt="Sheet page" ' +
                    'title="Click to enlarge">');
                h.push('<span class="oc-zoomhint">Click to enlarge</span>');
            } else {
                h.push('<div class="oc-noimg">photo not kept after reload</div>');
            }
            h.push("</div>");
            h.push('<div class="oc-body">');
            h.push('<div class="oc-head"><label class="oc-rolllab">Roll ' +
                '<input class="oc-roll" value="' + esc(s.roll) + '" ' +
                'aria-label="Roll number"></label>');
            h.push('<span class="oc-file" title="' + esc(s.fileName) + '">' +
                esc(s.fileName) + "</span>");
            h.push('<button class="oc-remove" title="Remove this sheet">Remove</button>');
            h.push("</div>");
            h.push('<div class="oc-score">' + scoreHtml(s) + "</div>");
            h.push('<div class="oc-warns">' + warnHtml(s) + "</div>");
            if (g) {
                h.push('<div class="oc-grid">');
                for (b = 0; b < BLOCKS; b++) {
                    h.push('<div class="oc-block">');
                    for (r = 0; r < ROWS; r++) {
                        q = b * ROWS + r;
                        h.push('<span class="oc-qnum">' + (q + 1) + "</span>");
                        h.push(chipHtml(s, q, g));
                    }
                    h.push("</div>");
                }
                h.push("</div>");
            } else {
                h.push('<div class="oc-empty">This page uses the wider ' +
                    '5 column-block OMR form, which this checker does not ' +
                    'read. It is left out of the average, the CSV totals ' +
                    'and the per-question accuracy - grade it by hand.</div>');
            }
            h.push("</div></div>");
        }
        el.innerHTML = h.join("");
    }

    function renderSummary() {
        var el = $("ocSummaryTable");
        if (!el) return;
        if (state.sheets.length === 0) {
            el.innerHTML = "";
            var qs = $("ocQStats");
            if (qs) qs.innerHTML = "";
            return;
        }
        var h = ["<table class=\"oc-tbl\"><thead><tr>" +
            "<th>Roll</th><th>File</th><th>Correct</th><th>Wrong</th><th>Blank</th>" +
            "<th>Marks</th><th>%</th><th>Flags</th></tr></thead><tbody>"];
        var i, sumPct = 0, gradedCount = 0;
        for (i = 0; i < state.sheets.length; i++) {
            var s = state.sheets[i], g = s.grade;
            if (g) { sumPct += g.percent; gradedCount++; }
            h.push("<tr><td>" + esc(s.roll) + "</td><td>" + esc(s.fileName) +
                "</td><td>" + (g ? g.correct : "&mdash;") + "</td><td>" +
                (g ? g.wrong : "&mdash;") + "</td><td>" +
                (g ? g.blank : "&mdash;") + "</td><td>" +
                (g ? g.marks + "/" + g.total : "&mdash;") + "</td><td>" +
                (g ? g.percent : "&mdash;") + "</td><td>" +
                esc((s.warnings || []).join("; ")) +
                "</td></tr>");
        }
        var avg = gradedCount
            ? Math.round((sumPct / gradedCount) * 100) / 100 : 0;
        var avgLabel = gradedCount === state.sheets.length
            ? "Average" : "Average (" + gradedCount + " graded)";
        h.push("</tbody><tfoot><tr><th colspan=\"6\">" + avgLabel + "</th><th>" +
            avg + "%</th><th></th></tr></tfoot></table>");
        el.innerHTML = h.join("");

        var stats = questionStats(state.sheets);
        var qs = $("ocQStats");
        if (!qs) return;
        var cells = [];
        for (i = 0; i < stats.length; i++) {
            var st = stats[i];
            var band = st.accuracy >= 80 ? " good" : (st.accuracy >= 50 ? " mid" : " low");
            cells.push('<span class="oc-qs' + band + '" title="Q' + st.q + ": " +
                st.correct + " right, " + st.wrong + " wrong, " + st.blank +
                ' blank">' + st.q + " " + st.accuracy + "%</span>");
        }
        qs.innerHTML = cells.join("");
    }

    function renderAll() {
        gradeAll();
        renderKeyChips();
        renderSheets();
        renderSummary();
    }

    /* --------------------------- interaction ----------------------------- */

    function persistSheets() {
        var meta = [], i;
        for (i = 0; i < state.sheets.length; i++) {
            var s = state.sheets[i];
            meta.push({ id: s.id, fileName: s.fileName, roll: s.roll,
                        answers: s.answers, multis: s.multis,
                        warnings: s.warnings, angle: s.angle,
                        editedQ: s.editedQ || [] });
        }
        saveSheets(meta);
    }

    function applyKeyText(text, sourceLabel) {
        var parsed = parseKey(text);
        if (parsed.count === 0) {
            status("ocKeyStatus", "No answers found in " + sourceLabel + ".", false);
            return false;
        }
        state.key = parsed.key;
        state.keyText = text;
        saveKeyText(text);
        var msg = "Key applied: " + parsed.count + "/" + QCOUNT + " from " + sourceLabel;
        if (parsed.missing.length) {
            msg += " (missing: " + parsed.missing.slice(0, 8).join(", ") +
                (parsed.missing.length > 8 ? ", ..." : "") + ")";
        }
        status("ocKeyStatus", msg, parsed.count === QCOUNT);
        renderAll();
        return true;
    }

    function pushSheet(res, fileName, thumb) {
        var edited = [];
        state.sheets.push({
            id: "S" + Date.now() + "-" + (sheetSeq++),
            fileName: fileName,
            roll: nextRollFrom(state.sheets),
            answers: res.answers,
            multis: res.multis,
            warnings: res.warnings || [],
            angle: res.angle || 0,
            thumb: thumb || null,
            editedQ: edited
        });
        persistSheets();
        renderAll();
    }

    function imageToData(img) {
        var maxSide = MAX_SIDE;
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        var ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        var data = ctx.getImageData(0, 0, w, h);
        var tw = Math.min(w, 500);
        var th = Math.max(1, Math.round(h * (tw / w)));
        var tv = document.createElement("canvas");
        tv.width = tw;
        tv.height = th;
        var tctx = tv.getContext("2d");
        tctx.drawImage(cv, 0, 0, tw, th);
        return { data: data, thumb: tv.toDataURL("image/jpeg", 0.72) };
    }

    function scanSource(data, thumb, fileName) {
        var res = scan(data);
        pushSheet(res, fileName, thumb);
        return res;
    }

    function handleFile(file, done) {
        if (!file) { done(); return; }
        if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
            pdfToSheets(file, function (err, pages) {
                if (err) {
                    status("ocUploadStatus", String(err.message || err), false);
                    done();
                    return;
                }
                if (pages.length === 0) {
                    status("ocUploadStatus", "No pages found in " + file.name + ".", false);
                    done();
                    return;
                }
                var i = 0;
                var next = function () {
                    if (i >= pages.length) {
                        status("ocUploadStatus", "Scanned " + pages.length +
                            " page(s) from " + file.name + ".", true);
                        done();
                        return;
                    }
                    var p = pages[i];
                    i++;
                    var c = p.canvas;
                    scanSource(c.getContext("2d").getImageData(0, 0, c.width, c.height),
                        c.toDataURL("image/jpeg", 0.72), p.name);
                    setTimeout(next, 0);
                };
                next();
            });
            return;
        }
        if (file.type.indexOf("image/") !== 0) {
            status("ocUploadStatus", "Skipped " + file.name + " (not an image or PDF).", false);
            done();
            return;
        }
        var reader = new FileReader();
        reader.onerror = function () {
            status("ocUploadStatus", "Could not read " + file.name + ".", false);
            done();
        };
        reader.onload = function (e) {
            var img = new Image();
            img.onload = function () {
                var src = imageToData(img);
                scanSource(src.data, src.thumb, file.name);
                done();
            };
            img.onerror = function () {
                status("ocUploadStatus", "Could not decode " + file.name + ".", false);
                done();
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    function handleFiles(files) {
        files = files || [];
        var list = [], i;
        for (i = 0; i < files.length; i++) list.push(files[i]);
        if (list.length === 0) return;
        status("ocUploadStatus", "Scanning " + list.length + " file(s)...", true);
        var idx = 0;
        var next = function () {
            idx++;
            if (idx >= list.length) {
                status("ocUploadStatus", "Done. " + state.sheets.length +
                    " sheet(s) total - check each card, then export CSV.", true);
                return;
            }
            handleFile(list[idx], next);
        };
        handleFile(list[0], next);
    }

    function cycleAnswer(sheet, q) {
        var order = ["A", "B", "C", "D", null];
        var cur = sheet.answers[q];
        var pos = order.indexOf(cur);
        var nextVal = order[(pos + 1) % order.length];
        if (pos < 0) nextVal = "A";
        sheet.answers[q] = nextVal;
        sheet.multis[q] = false;
        sheet.editedQ = sheet.editedQ || [];
        if (sheet.editedQ.indexOf(q) < 0) sheet.editedQ.push(q);
        persistSheets();
        renderAll();
    }

    function findSheet(id) {
        for (var i = 0; i < state.sheets.length; i++) {
            if (state.sheets[i].id === id) return state.sheets[i];
        }
        return null;
    }

    // Full-page view of a sheet photo so a doubtful card can be checked
    // against the original without leaving the page.
    function openZoom(src) {
        var z = $("ocZoom"), im = $("ocZoomImg");
        if (!z || !im || !src) return;
        im.src = src;
        z.hidden = false;
    }

    function closeZoom() {
        var z = $("ocZoom");
        if (z) z.hidden = true;
    }

    function wireEvents() {
        var apply = $("ocKeyApply");
        if (apply) apply.onclick = function () {
            applyKeyText($("ocKeyText").value, "the key box");
        };
        var saved = $("ocKeySaved");
        if (saved) saved.onclick = function () {
            status("ocKeyStatus", "Reading saved paper...", true);
            keyFromExam(function (err, picked) {
                if (err) {
                    status("ocKeyStatus", String(err.message || err), false);
                    return;
                }
                $("ocKeyText").value = keyToText(picked.key);
                applyKeyText($("ocKeyText").value,
                    'saved paper "' + picked.title + '" (' + picked.count + ")");
            });
        };
        var pdfBtn = $("ocKeyPdf");
        if (pdfBtn) pdfBtn.onclick = function () { $("ocKeyPdfFile").click(); };
        var pdfFile = $("ocKeyPdfFile");
        if (pdfFile) pdfFile.onchange = function () {
            var f = pdfFile.files && pdfFile.files[0];
            pdfFile.value = "";
            if (!f) return;
            status("ocKeyStatus", "Reading key PDF...", true);
            keyFromPdf(f, function (err, out) {
                if (err) {
                    status("ocKeyStatus", String(err.message || err), false);
                    return;
                }
                if (out.parsed.count === 0) {
                    status("ocKeyStatus", "No key text found in " + f.name +
                        " (scanned image PDF?). Paste the key instead.", false);
                    return;
                }
                $("ocKeyText").value = out.text;
                applyKeyText(out.text, f.name);
            });
        };
        var marks = $("ocMarks");
        if (marks) marks.onchange = function () {
            var v = parseFloat(marks.value);
            if (!isFinite(v) || v <= 0) v = 0.5;
            state.marksPerQ = v;
            marks.value = v;
            saveMarks(v);
            renderAll();
        };
        var files = $("ocFiles");
        if (files) files.onchange = function () {
            handleFiles(files.files);
            files.value = "";
        };
        var csv = $("ocCsv");
        if (csv) csv.onclick = function () {
            if (state.sheets.length === 0) {
                status("ocSummaryStatus", "No sheets to export yet.", false);
                return;
            }
            downloadCsv(state.sheets, state.key, state.marksPerQ);
            status("ocSummaryStatus", "CSV downloaded (summary + per-question).", true);
        };
        var clear = $("ocClear");
        if (clear) clear.onclick = function () {
            if (state.sheets.length === 0) return;
            if (!confirm("Remove all " + state.sheets.length +
                " sheet results from this page?")) return;
            state.sheets = [];
            persistSheets();
            renderAll();
            status("ocSummaryStatus", "All sheets cleared.", true);
        };
        var clearSheets = $("ocClearSheets");
        if (clearSheets) clearSheets.onclick = function () {
            if (state.sheets.length === 0) {
                status("ocSheetsStatus", "No scanned pages to clear.", false);
                return;
            }
            if (!confirm("Clear all " + state.sheets.length +
                " scanned pages (previous attempts)?")) return;
            state.sheets = [];
            persistSheets();
            renderAll();
            status("ocSheetsStatus", "Scanned pages cleared.", true);
        };
        var zoom = $("ocZoom");
        if (zoom) zoom.onclick = closeZoom;
        document.onkeydown = function (ev) {
            if (ev && ev.keyCode === 27) closeZoom();
        };
        var sheetsEl = $("ocSheets");
        if (sheetsEl) {
            sheetsEl.onclick = function (ev) {
                var t = ev.target;
                while (t && t !== sheetsEl && !t.className &&
                       t.tagName !== "IMG") t = t.parentNode;
                if (!t || t === sheetsEl) return;
                var card = t;
                while (card && card !== sheetsEl && card.className.indexOf("oc-card") < 0) {
                    card = card.parentNode;
                }
                if (!card || card === sheetsEl) return;
                var sheet = findSheet(card.getAttribute("data-id"));
                if (!sheet) return;
                if (t.className.indexOf("oc-chip") >= 0) {
                    cycleAnswer(sheet, parseInt(t.getAttribute("data-q"), 10));
                } else if (t.className.indexOf("oc-remove") >= 0) {
                    if (!confirm("Remove sheet for roll " + sheet.roll + "?")) return;
                    state.sheets.splice(state.sheets.indexOf(sheet), 1);
                    persistSheets();
                    renderAll();
                } else if (t.tagName === "IMG" ||
                           t.className.indexOf("oc-zoomhint") >= 0) {
                    var zImg = t.tagName === "IMG" ? t :
                        t.parentNode.getElementsByTagName("img")[0];
                    if (zImg && zImg.src) openZoom(zImg.src);
                }
            };
            sheetsEl.onchange = function (ev) {
                if (ev.target.className.indexOf("oc-roll") < 0) return;
                var card = ev.target;
                while (card && card !== sheetsEl && card.className.indexOf("oc-card") < 0) {
                    card = card.parentNode;
                }
                if (!card || card === sheetsEl) return;
                var sheet = findSheet(card.getAttribute("data-id"));
                if (!sheet) return;
                sheet.roll = ev.target.value;
                persistSheets();
                renderSummary();
            };
        }
    }

    /* ----------------------------- init ---------------------------------- */

    function init() {
        state.keyText = loadKeyText();
        state.key = parseKey(state.keyText).key;
        state.marksPerQ = loadMarks();
        var restored = loadSheets(), i;
        for (i = 0; i < restored.length; i++) {
            restored[i].thumb = null;
            restored[i].editedQ = restored[i].editedQ || [];
        }
        state.sheets = restored;
        var ta = $("ocKeyText");
        if (ta) ta.value = state.keyText;
        var mk = $("ocMarks");
        if (mk) mk.value = state.marksPerQ;
        wireEvents();
        renderAll();
        if (state.keyText) {
            var parsed = parseKey(state.keyText);
            status("ocKeyStatus", "Loaded saved key: " + parsed.count + "/" + QCOUNT + ".",
                parsed.count === QCOUNT);
        } else {
            status("ocKeyStatus", "Paste the answer key (1. C 2. C ... or CDCD...).", true);
        }
    }

    /* ---------------------------- exports -------------------------------- */

    return {
        ROWS: ROWS,
        BLOCKS: BLOCKS,
        OPTS: OPTS,
        QCOUNT: QCOUNT,
        COLS: COLS,
        LETTERS: LETTERS,
        emptyAnswers: emptyAnswers,
        parseKey: parseKey,
        keyToText: keyToText,
        normLetter: normLetter,
        gradeSheet: gradeSheet,
        questionStats: questionStats,
        nextRollFrom: nextRollFrom,
        scan: scan,
        buildCsv: buildCsv,
        initPage: init
    };
})();

// Page wiring runs only on the standalone checker page (it owns the
// #ocKeyText element). The Learning Hub loads this file as a library for
// parseKey/gradeSheet/questionStats and must never trigger init here.
if (typeof document !== "undefined") {
    var omrCheckTryInit = function () {
        if (typeof OMRLab === "undefined" || !OMRLab.initPage) return;
        if (!document.getElementById("ocKeyText")) return;
        OMRLab.initPage();
    };
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", omrCheckTryInit);
    } else {
        omrCheckTryInit();
    }
}
