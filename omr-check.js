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

    /* ------------------------- table detection -------------------------- */

    // Answer bubbles as connected components. The printed rings are light
    // grey and land above the Otsu split, so grid detection runs on its
    // own, more permissive threshold. Only round components of one
    // dominant size survive. The roundness band is loose because a
    // shaded bubble quantises a pixel or two wider than an empty ring,
    // and the size test is repeated on the short side because the
    // question numbers are as wide as a bubble once the deskew
    // resamples them, while staying far shorter.
    function findRings(g, cut) {
        var comps = OMR.components(g.data, g.width, g.height, cut);
        var mid = [], i, c, w, h, s, ar;
        for (i = 0; i < comps.length; i++) {
            c = comps[i];
            w = c.x1 - c.x0 + 1;
            h = c.y1 - c.y0 + 1;
            s = w > h ? w : h;
            if (s < 12 || s > 140) continue;
            ar = w / h;
            if (ar < 0.75 || ar > 1.35) continue;
            if (c.area < 40) continue;
            mid.push({ cx: c.cx, cy: c.cy, s: s, m: w < h ? w : h });
        }
        if (mid.length < 40) return { rings: [], d0: 0 };
        var hist = {}, best = 0, bestN = 0, k;
        for (i = 0; i < mid.length; i++) {
            k = mid[i].s >> 1;
            hist[k] = (hist[k] || 0) + 1;
            if (hist[k] > bestN) { bestN = hist[k]; best = k; }
        }
        // Sixty questions carry sixty times four bubbles, so a readable
        // sheet always has one bubble size far ahead of everything else.
        if (bestN < 80) return { rings: [], d0: 0 };
        var d0 = best * 2;
        var lo = Math.round(d0 * 0.85), hi = Math.round(d0 * 1.25);
        var mLo = Math.round(d0 * 0.75);
        var rings = [];
        for (i = 0; i < mid.length; i++) {
            if (mid[i].s < lo || mid[i].s > hi) continue;
            if (mid[i].m < mLo) continue;
            rings.push(mid[i]);
        }
        return { rings: rings, d0: d0 };
    }

    // Row centres of a page: the y-bands the bubbles fall into. A band
    // holding fewer bubbles than one row can carry is the version box or
    // the example bubbles in the header, and drops out here.
    function bandRows(rings, d0) {
        var sorted = rings.slice().sort(function (a, b) { return a.cy - b.cy; });
        var gap = Math.max(4, Math.round(d0 * 0.8));
        var bands = [], cur = [], i, j;
        for (i = 0; i < sorted.length; i++) {
            if (cur.length === 0 ||
                sorted[i].cy - cur[cur.length - 1].cy <= gap) {
                cur.push(sorted[i]);
            } else {
                bands.push(cur);
                cur = [sorted[i]];
            }
        }
        if (cur.length) bands.push(cur);
        var out = [];
        for (i = 0; i < bands.length; i++) {
            if (bands[i].length < 8) continue;
            var sum = 0;
            for (j = 0; j < bands[i].length; j++) sum += bands[i][j].cy;
            out.push({ cy: sum / bands[i].length, rings: bands[i] });
        }
        return out;
    }

    // Rows of one table sit a row pitch apart, while two tables are
    // separated by far more than that (the board sheet puts a banner
    // between them). A gap over 1.6x the typical pitch therefore starts a
    // new table; the jitter inside one table never reaches it.
    function splitTables(bands) {
        if (bands.length < 2) return bands.length ? [bands] : [];
        var gaps = [], i;
        for (i = 1; i < bands.length; i++) {
            gaps.push(bands[i].cy - bands[i - 1].cy);
        }
        var sorted = gaps.slice().sort(function (a, b) { return a - b; });
        var med = sorted[sorted.length >> 1];
        var out = [], cur = [bands[0]];
        for (i = 1; i < bands.length; i++) {
            if (gaps[i - 1] > med * 1.6) {
                out.push(cur);
                cur = [bands[i]];
            } else {
                cur.push(bands[i]);
            }
        }
        out.push(cur);
        return out;
    }

    // Bubble columns of one table. Components are pooled across the rows
    // and clustered on x; a cluster only a couple of rows contribute to
    // is a stray mark rather than a bubble column and is dropped. Null
    // unless the columns resolve to whole groups of four.
    function tableCols(table, d0, why) {
        var xs = [], i, j;
        for (i = 0; i < table.length; i++) {
            for (j = 0; j < table[i].rings.length; j++) {
                xs.push(table[i].rings[j].cx);
            }
        }
        var clusters = OMR.cluster1d(xs, Math.max(4, Math.round(d0 * 0.75)));
        // A column qualifies by appearing in a majority of the rows. A
        // stricter fraction would throw away a real column whose rings
        // were lost where the question number printed close beside it and
        // merged with the ring under the deskew resampling - the column
        // then disappears and a whole group of four goes missing.
        var need = Math.max(2, Math.floor(table.length / 2) + 1);
        var kept = [];
        for (i = 0; i < clusters.length; i++) {
            if (clusters[i].items.length >= need) kept.push(clusters[i]);
        }
        if (kept.length < OPTS || kept.length % OPTS !== 0) {
            // The count alone says which of the two failure modes this is:
            // too few columns survived the support test, or the columns
            // that survived are not a whole number of four-option groups.
            if (why) why.push("cols:" + kept.length + "/" + clusters.length);
            return null;
        }
        var colX = [];
        for (i = 0; i < kept.length; i++) colX.push(kept[i].center);
        return colX;
    }

    // Every answer table on a deskewed page: bubble rings, row bands,
    // tables split on wide gaps, columns per table. The caller checks
    // that the tables add up to the full question count, and that sum is
    // what separates a layout this scanner understands from any other
    // form. Tables are returned top to bottom, so their offsets run in
    // question order.
    function findTables(g, cut, why) {
        var found = findRings(g, cut);
        if (!found.rings.length) {
            if (why) why.push("no-rings");
            return null;
        }
        var bands = bandRows(found.rings, found.d0);
        if (bands.length < 2) {
            if (why) why.push("rows:" + bands.length);
            return null;
        }
        var parts = splitTables(bands);
        var tables = [], offset = 0, i;
        for (i = 0; i < parts.length; i++) {
            if (parts[i].length < 2) continue;
            var colX = tableCols(parts[i], found.d0, why);
            if (!colX) continue;
            var groups = colX.length / OPTS;
            tables.push({ bands: parts[i], colX: colX, rows: parts[i].length,
                          groups: groups, offset: offset });
            offset += parts[i].length * groups;
        }
        if (tables.length === 0) {
            if (why) why.push("no-tables");
            return null;
        }
        return { tables: tables, total: offset, d0: found.d0 };
    }

    // Median gap between neighbouring column centres. The group
    // separators are wider than the gaps inside a group, so the median
    // (not the minimum) is the column pitch.
    function colPitch(colX) {
        if (colX.length < 2) return 40;
        var gaps = [], i;
        for (i = 1; i < colX.length; i++) gaps.push(colX[i] - colX[i - 1]);
        gaps.sort(function (a, b) { return a - b; });
        return gaps[gaps.length >> 1] || 40;
    }

    function rowPitch(bands) {
        if (bands.length < 2) return 40;
        var gaps = [], i;
        for (i = 1; i < bands.length; i++) {
            gaps.push(bands[i].cy - bands[i - 1].cy);
        }
        gaps.sort(function (a, b) { return a - b; });
        return gaps[gaps.length >> 1] || 40;
    }

    // The bubble sitting on one lattice position, or null when the cell
    // carries no detected ring. The reach is half a column and half a
    // row, so a ring from the neighbouring cell can never be borrowed:
    // reading the lattice position instead reports the cell as empty.
    function nearestRing(rings, x, y, reach) {
        var best = null, bestD = reach, i;
        for (i = 0; i < rings.length; i++) {
            var dx = rings[i].cx - x, dy = rings[i].cy - y;
            var d2 = dx * dx + dy * dy;
            if (d2 <= bestD) { bestD = d2; best = rings[i]; }
        }
        return best;
    }

    // Split the per-question fill ratios into blank / shaded with Otsu
    // (floored at 0.35), then read each question: 0 shaded = blank, 1 =
    // the letter, 2+ = flagged multi-mark with the strongest bubble
    // recorded as the answer. The letters printed inside the bubbles are
    // grey and count towards a cell's ratio, which is why the split is
    // taken over the ratios rather than over the raw pixels: an empty
    // cell then sits far below a filled one instead of beside it.
    function decodeCells(cells) {
        var n = cells.length * OPTS;
        var scaled = new Uint8Array(n), i, j, k = 0;
        for (i = 0; i < cells.length; i++) {
            for (j = 0; j < OPTS; j++) {
                var v = Math.round(cells[i][j] * 255);
                scaled[k++] = v < 0 ? 0 : (v > 255 ? 255 : v);
            }
        }
        var t = OMR.otsu(scaled) / 255;
        if (t < 0.35) t = 0.35;
        var answers = emptyAnswers(null), multis = emptyAnswers(false);
        var shadedTotal = 0;
        for (i = 0; i < QCOUNT; i++) {
            var shaded = 0, strongest = -1, strongestR = -1;
            for (j = 0; j < OPTS; j++) {
                var ratio = cells[i][j];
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
        if (shadedTotal > n * 0.97) warnings.push("mostly-filled");
        return { answers: answers, multis: multis, threshold: t,
                 warnings: warnings };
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
            // and the bubble rings are thin and light grey, so they land on
            // the paper side of that split. Grid detection therefore runs
            // on its own, more permissive threshold; fill sampling keeps
            // the strict Otsu value, which the grey letters printed inside
            // the bubbles still fall under and so contribute to a cell's
            // ratio without ever matching a filled one.
            var lineCut = cutoff + Math.round((255 - cutoff) * 0.4);
            if (lineCut > 235) lineCut = 235;
            var bubbleCut = cutoff + Math.round((255 - cutoff) * 0.65);
            if (bubbleCut > 248) bubbleCut = 248;
            var why = [];
            var found = findTables(gR, bubbleCut, why);
            if (dbg) {
                dbg.cutoff = cutoff;
                dbg.lineCut = lineCut;
                dbg.bubbleCut = bubbleCut;
                dbg.tablesWhy = why;
            }
            if (!found) {
                return failScan(theta, ["grid-not-found"],
                    "stage:tables(" + why.join(",") + ")");
            }
            if (dbg) {
                dbg.total = found.total;
                dbg.d0 = found.d0;
                dbg.tables = [];
                for (var ft = 0; ft < found.tables.length; ft++) {
                    dbg.tables.push(found.tables[ft].rows + "x" +
                        found.tables[ft].colX.length + "@" +
                        found.tables[ft].offset);
                }
            }
            if (found.total !== QCOUNT) {
                // A well-formed grid that does not add up to sixty cells is
                // a different OMR form rather than a damaged page. It is
                // surfaced as its own status so the card can say so instead
                // of showing a wrong-looking score.
                return { ok: false, unsupported: true, angle: theta,
                         answers: emptyAnswers(null),
                         multis: emptyAnswers(false), threshold: 0,
                         warnings: ["unsupported-layout"] };
            }
            // The sample disc stays well inside a bubble: at a third of the
            // bubble size it covers the mark a student makes while missing
            // the ring, and the grey letter in the middle stays small
            // enough that an empty cell reads far below a filled one.
            var rad = Math.max(4, Math.round(found.d0 * 0.3));
            var cells = [], qi;
            for (qi = 0; qi < QCOUNT; qi++) cells.push([0, 0, 0, 0]);
            var pi, ri, ci;
            for (pi = 0; pi < found.tables.length; pi++) {
                var tb = found.tables[pi];
                var pitchX = colPitch(tb.colX), pitchY = rowPitch(tb.bands);
                var reach = (pitchX * 0.5) * (pitchX * 0.5) +
                            (pitchY * 0.5) * (pitchY * 0.5);
                for (ri = 0; ri < tb.bands.length; ri++) {
                    var band = tb.bands[ri];
                    for (ci = 0; ci < tb.colX.length; ci++) {
                        var ring = nearestRing(band.rings, tb.colX[ci],
                                               band.cy, reach);
                        var sx = ring ? ring.cx : tb.colX[ci];
                        var sy = ring ? ring.cy : band.cy;
                        // Columns run as whole groups of four, so a group
                        // owns `rows` consecutive questions and its option
                        // j sits in every one of them.
                        var q = tb.offset +
                            ((ci / OPTS) | 0) * tb.rows + ri;
                        cells[q][ci % OPTS] =
                            OMR.sampleRatio(gR, sx, sy, rad, cutoff);
                    }
                }
            }
            var decoded = decodeCells(cells);
            if (dbg) dbg.threshold = decoded.threshold;
            return { ok: true, angle: theta, answers: decoded.answers,
                     multis: decoded.multis, threshold: decoded.threshold,
                     warnings: decoded.warnings };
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
