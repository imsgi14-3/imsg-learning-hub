var OMR = (function() {

    function toGray(img) {
        var w = img.width, h = img.height, n = w * h;
        var g = new Uint8Array(n);
        for (var i = 0; i < n; i++) {
            var o = i * 4;
            g[i] = (img.data[o] * 299 + img.data[o + 1] * 587 + img.data[o + 2] * 114) / 1000 | 0;
        }
        return { data: g, width: w, height: h };
    }

    function otsu(g) {
        var hist = new Array(256), i;
        for (i = 0; i < 256; i++) hist[i] = 0;
        for (i = 0; i < g.length; i++) hist[g[i]]++;
        var total = g.length, sum = 0;
        for (i = 0; i < 256; i++) sum += i * hist[i];
        var sumB = 0, wB = 0, best = 0, threshold = 127;
        for (i = 0; i < 256; i++) {
            wB += hist[i];
            if (wB === 0) continue;
            var wF = total - wB;
            if (wF === 0) break;
            sumB += i * hist[i];
            var mB = sumB / wB, mF = (sum - sumB) / wF;
            var between = wB * wF * (mB - mF) * (mB - mF);
            if (between > best) { best = between; threshold = i; }
        }
        return threshold;
    }

    function components(g, w, h, threshold) {
        var labels = new Int32Array(w * h);
        var comps = [];
        var stack = new Int32Array(w * h);
        var id = 0;
        for (var start = 0; start < w * h; start++) {
            if (labels[start] !== 0 || g[start] > threshold) continue;
            id++;
            var sp = 0;
            stack[sp++] = start;
            labels[start] = id;
            var area = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
            while (sp > 0) {
                var p = stack[--sp];
                var x = p % w, y = (p / w) | 0;
                area++; sx += x; sy += y;
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
                if (x > 0 && !labels[p - 1] && g[p - 1] <= threshold) { labels[p - 1] = id; stack[sp++] = p - 1; }
                if (x < w - 1 && !labels[p + 1] && g[p + 1] <= threshold) { labels[p + 1] = id; stack[sp++] = p + 1; }
                if (y > 0 && !labels[p - w] && g[p - w] <= threshold) { labels[p - w] = id; stack[sp++] = p - w; }
                if (y < h - 1 && !labels[p + w] && g[p + w] <= threshold) { labels[p + w] = id; stack[sp++] = p + w; }
            }
            comps.push({ cx: sx / area, cy: sy / area, x0: x0, y0: y0, x1: x1, y1: y1, area: area });
        }
        return comps;
    }

    function pickCornerQuads(cand, W, H) {
        if (!cand.length) return null;
        var maxArea = 0, i, c;
        for (i = 0; i < cand.length; i++) if (cand[i].area > maxArea) maxArea = cand[i].area;
        var minArea = maxArea * 0.25;
        var quads = [null, null, null, null];
        for (i = 0; i < cand.length; i++) {
            c = cand[i];
            if (c.area < minArea) continue;
            var qi = (c.cx < W / 2 ? 0 : 1) + (c.cy < H / 2 ? 0 : 2);
            if (!quads[qi] || c.area > quads[qi].area) quads[qi] = c;
        }
        if (!quads[0] || !quads[1] || !quads[2] || !quads[3]) return null;
        return [quads[0], quads[1], quads[3], quads[2]];
    }

    // Photocopies turn the printed solid corner squares into faint
    // rings: pass 1 finds solid squares near the edges, pass 2 accepts
    // hollow ones (fill 0.06-0.6) whose inner half is paper-white.
    function hollowCenter(g, W, H, c) {
        var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
        var x0 = Math.floor(c.x0 + bw * 0.25), x1 = Math.ceil(c.x1 - bw * 0.25);
        var y0 = Math.floor(c.y0 + bh * 0.25), y1 = Math.ceil(c.y1 - bh * 0.25);
        var light = 0, tot = 0, x, y;
        for (y = y0; y <= y1; y++) {
            if (y < 0 || y >= H) continue;
            for (x = x0; x <= x1; x++) {
                if (x < 0 || x >= W) continue;
                tot++;
                if (g[y * W + x] > 190) light++;
            }
        }
        return tot > 0 && light / tot >= 0.85;
    }

    // A printed corner square is a dense black block. Clipped by the
    // scanner edge it survives only as a sliver, but its fill stays high,
    // while page furniture (CamScanner logo, stamps) sits near 0.73 and
    // filled bubbles at 0.785 - so fill >= 0.85 separates real squares
    // from everything else that lives in a page corner.
    function isSolidCorner(c, W, H) {
        var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
        var mx = Math.max(bw, bh), mn = Math.min(bw, bh);
        if (c.area < 60) return false;
        if (c.area / (bw * bh) < 0.85) return false;
        if (mx < 30 || mn < 8) return false;
        if (Math.min(c.cx, W - c.cx) / W > 0.32) return false;
        if (Math.min(c.cy, H - c.cy) / H > 0.32) return false;
        return true;
    }

    function biggestPerQuadrant(list, W, H) {
        var quads = [null, null, null, null], i, qi;
        for (i = 0; i < list.length; i++) {
            qi = (list[i].cx < W / 2 ? 0 : 1) + (list[i].cy < H / 2 ? 0 : 2);
            if (!quads[qi] || list[i].area > quads[qi].area) quads[qi] = list[i];
        }
        return quads;
    }

    // Three corners predict the fourth: the four squares form a
    // rectangle, so TL = TR + BL - BR (and symmetrically for the other
    // three). Rejects points outside the page or in the wrong half -
    // which is exactly how a stray blob sitting in the missing quadrant
    // is caught - so a clipped corner can still be reconstructed while a
    // logo cannot masquerade as one.
    function completeParallelogram(sq, W, H) {
        var miss = -1, i;
        for (i = 0; i < 4; i++) if (!sq[i]) miss = i;
        if (miss < 0) return sq;
        var opp = miss === 0 ? 3 : miss === 3 ? 0 : miss === 1 ? 2 : 1;
        if (!sq[opp]) return null;
        var a = -1, b = -1;
        for (i = 0; i < 4; i++) {
            if (i === miss || i === opp) continue;
            if (a < 0) a = i; else b = i;
        }
        if (a < 0 || b < 0) return null;
        var px = sq[a].cx + sq[b].cx - sq[opp].cx;
        var py = sq[a].cy + sq[b].cy - sq[opp].cy;
        if (!(px > 0 && px < W && py > 0 && py < H)) return null;
        if ((miss === 0 || miss === 2) ? px > W / 2 : px < W / 2) return null;
        if ((miss === 0 || miss === 1) ? py > H / 2 : py < H / 2) return null;
        sq[miss] = { cx: px, cy: py, x0: px, y0: py, x1: px, y1: py, area: 0 };
        return sq;
    }

    function findCornerSquares(gimg) {
        var W = gimg.width, H = gimg.height;
        var i, c, cand = [], comps, cutoff;

        // Stage 1: dense solid squares at a generous cutoff, so a sliver
        // clipped by the scan edge still counts. Four of them is the
        // common case (clean prints and CamScanner sheets alike) and the
        // most trustworthy answer, which is why it runs before the
        // area-based pass that a logo could otherwise win.
        cutoff = Math.min(otsu(gimg.data), 150);
        comps = components(gimg.data, W, H, cutoff);
        var solid = [];
        for (i = 0; i < comps.length; i++) if (isSolidCorner(comps[i], W, H)) solid.push(comps[i]);
        var sq = biggestPerQuadrant(solid, W, H);
        var have = 0;
        for (i = 0; i < 4; i++) if (sq[i]) have++;
        if (have === 4) return [sq[0], sq[1], sq[3], sq[2]];

        // Photocopies turn the printed solid squares into faint rings:
        // collect them once (same cutoff as stage 1) and reuse for both
        // the missing-quadrant fill and the final ring pass below.
        cand = [];
        for (i = 0; i < comps.length; i++) {
            c = comps[i];
            var rw = c.x1 - c.x0 + 1, rh = c.y1 - c.y0 + 1;
            if (c.area < 30 || c.area > W * H / 40) continue;
            var rfill = c.area / (rw * rh);
            if (rfill < 0.06 || rfill > 0.6 || rw / rh < 0.55 || rw / rh > 1.8) continue;
            if (Math.min(c.cx, W - c.cx) / W > 0.30) continue;
            if (Math.min(c.cy, H - c.cy) / H > 0.30) continue;
            if (!hollowCenter(gimg.data, W, H, c)) continue;
            cand.push(c);
        }

        if (have === 3) {
            // Exactly one square is unaccounted for. A real faint ring in
            // that quadrant beats any guess - but only if it is actually
            // square-sized: the fragments of the CamScanner logo measure
            // 12-20px across where a printed corner ring is 26px or more,
            // so mid-size junk falls through to the geometry instead of
            // masquerading as the missing corner.
            var missQ = -1;
            for (i = 0; i < 4; i++) if (!sq[i]) missQ = i;
            var ringQ = biggestPerQuadrant(cand, W, H)[missQ];
            if (ringQ) {
                var rmx = Math.max(ringQ.x1 - ringQ.x0 + 1, ringQ.y1 - ringQ.y0 + 1);
                var rmn = Math.min(ringQ.x1 - ringQ.x0 + 1, ringQ.y1 - ringQ.y0 + 1);
                if (rmx >= 26 && rmn >= 22 && ringQ.area >= 150) {
                    sq[missQ] = ringQ;
                    return [sq[0], sq[1], sq[3], sq[2]];
                }
            }
            var par = completeParallelogram(sq, W, H);
            if (par) return [par[0], par[1], par[3], par[2]];
        }

        // Stage 2: the classic solid pass (any square-ish dark block),
        // kept for photocopies whose squares are too faint for stage 1.
        cand = [];
        cutoff = Math.min(otsu(gimg.data), 96);
        comps = components(gimg.data, W, H, cutoff);
        for (i = 0; i < comps.length; i++) {
            c = comps[i];
            var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
            if (c.area < 30 || c.area > W * H / 40) continue;
            var fill = c.area / (bw * bh);
            if (fill < 0.72 || bw / bh < 0.55 || bw / bh > 1.8) continue;
            if (Math.min(c.cx, W - c.cx) / W > 0.30) continue;
            if (Math.min(c.cy, H - c.cy) / H > 0.30) continue;
            cand.push(c);
        }
        var hit = pickCornerQuads(cand, W, H);
        if (hit) return hit;

        // Stage 3: hollow rings over the whole page.
        cand = [];
        cutoff = Math.min(otsu(gimg.data), 150);
        comps = components(gimg.data, W, H, cutoff);
        for (i = 0; i < comps.length; i++) {
            c = comps[i];
            var hw = c.x1 - c.x0 + 1, hh = c.y1 - c.y0 + 1;
            if (c.area < 30 || c.area > W * H / 40) continue;
            var hfill = c.area / (hw * hh);
            if (hfill < 0.06 || hfill > 0.6 || hw / hh < 0.55 || hw / hh > 1.8) continue;
            if (Math.min(c.cx, W - c.cx) / W > 0.30) continue;
            if (Math.min(c.cy, H - c.cy) / H > 0.30) continue;
            if (!hollowCenter(gimg.data, W, H, c)) continue;
            cand.push(c);
        }
        return pickCornerQuads(cand, W, H);
    }

    function gaussSolve(A, b) {
        var n = b.length, i, j, k;
        for (i = 0; i < n; i++) {
            var max = i;
            for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[max][i])) max = j;
            if (Math.abs(A[max][i]) < 1e-10) return null;
            if (max !== i) {
                var t = A[i]; A[i] = A[max]; A[max] = t;
                var tb = b[i]; b[i] = b[max]; b[max] = tb;
            }
            for (j = i + 1; j < n; j++) {
                var f = A[j][i] / A[i][i];
                if (f === 0) continue;
                for (k = i; k < n; k++) A[j][k] -= f * A[i][k];
                b[j] -= f * b[i];
            }
        }
        var x = new Array(n);
        for (i = n - 1; i >= 0; i--) {
            var s = b[i];
            for (j = i + 1; j < n; j++) s -= A[i][j] * x[j];
            x[i] = s / A[i][i];
        }
        return x;
    }

    function homography(from, to) {
        var A = [], b = [], i;
        for (i = 0; i < 4; i++) {
            var x = from[i].x, y = from[i].y, u = to[i].x, v = to[i].y;
            A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
            b.push(u);
            A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
            b.push(v);
        }
        return gaussSolve(A, b);
    }

    function bilinear(gimg, x, y) {
        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x > gimg.width - 1) x = gimg.width - 1;
        if (y > gimg.height - 1) y = gimg.height - 1;
        var x0 = x | 0, y0 = y | 0;
        var x1 = Math.min(x0 + 1, gimg.width - 1), y1 = Math.min(y0 + 1, gimg.height - 1);
        var fx = x - x0, fy = y - y0;
        var g = gimg.data;
        var p00 = g[y0 * gimg.width + x0], p10 = g[y0 * gimg.width + x1];
        var p01 = g[y1 * gimg.width + x0], p11 = g[y1 * gimg.width + x1];
        return ((p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy) | 0;
    }

    // Warp the output-space quad "from" onto the input-space quad "to".
    // rectify() is the corner-square special case; the table-border
    // fallback calls this directly with the answer grid's canonical box
    // so the grid lands exactly where corner rectification would have
    // put it and every downstream threshold keeps working unchanged.
    function warp(gimg, from, to, outW, outH) {
        var H = homography(from, to);
        if (!H) return null;
        var out = new Uint8Array(outW * outH);
        for (var y = 0; y < outH; y++) {
            for (var x = 0; x < outW; x++) {
                var d = H[6] * x + H[7] * y + 1;
                if (d === 0) { out[y * outW + x] = 255; continue; }
                var sx = (H[0] * x + H[1] * y + H[2]) / d;
                var sy = (H[3] * x + H[4] * y + H[5]) / d;
                out[y * outW + x] = bilinear(gimg, sx, sy);
            }
        }
        return { data: out, width: outW, height: outH };
    }

    function rectify(gimg, corners, outW, outH, m) {
        var from = [{ x: m, y: m }, { x: outW - m, y: m }, { x: outW - m, y: outH - m }, { x: m, y: outH - m }];
        var to = [], ci;
        for (ci = 0; ci < corners.length; ci++) to.push({ x: corners[ci].cx, y: corners[ci].cy });
        return warp(gimg, from, to, outW, outH);
    }

    function cluster1d(values, gap) {
        if (values.length === 0) return [];
        var sorted = values.slice().sort(function(a, b) { return a - b; });
        var out = [], cur = [sorted[0]], i;
        for (i = 1; i < sorted.length; i++) {
            if (sorted[i] - sorted[i - 1] <= gap) cur.push(sorted[i]);
            else { out.push(cur); cur = [sorted[i]]; }
        }
        out.push(cur);
        var clusters = [];
        for (i = 0; i < out.length; i++) {
            var sum = 0;
            for (var j = 0; j < out[i].length; j++) sum += out[i][j];
            clusters.push({ center: sum / out[i].length, items: out[i] });
        }
        return clusters;
    }

    function mergeCells(comps, maxDist) {
        var sorted = comps.slice().sort(function(a, b) { return a.cx - b.cx; });
        var used = [], cells = [], i, j;
        for (i = 0; i < sorted.length; i++) {
            if (used[i]) continue;
            used[i] = true;
            var acc = [sorted[i]];
            for (j = i + 1; j < sorted.length; j++) {
                if (used[j]) continue;
                if (Math.abs(sorted[j].cx - acc[acc.length - 1].cx) > maxDist) continue;
                var near = false;
                for (var k = 0; k < acc.length; k++) {
                    var dy = sorted[j].cy - acc[k].cy, ddx = sorted[j].cx - acc[k].cx;
                    if (ddx * ddx + dy * dy <= maxDist * maxDist) { near = true; break; }
                }
                if (near) { used[j] = true; acc.push(sorted[j]); }
            }
            var area = 0, sx = 0, sy = 0, x0 = acc[0].x0, y0 = acc[0].y0, x1 = acc[0].x1, y1 = acc[0].y1;
            for (k = 0; k < acc.length; k++) {
                area += acc[k].area; sx += acc[k].cx * acc[k].area; sy += acc[k].cy * acc[k].area;
                if (acc[k].x0 < x0) x0 = acc[k].x0;
                if (acc[k].y0 < y0) y0 = acc[k].y0;
                if (acc[k].x1 > x1) x1 = acc[k].x1;
                if (acc[k].y1 > y1) y1 = acc[k].y1;
            }
            cells.push({ cx: area ? sx / area : acc[0].cx, cy: area ? sy / area : acc[0].cy,
                         x0: x0, y0: y0, x1: x1, y1: y1, area: area });
        }
        return cells;
    }

    function sampleRatio(gimg, cx, cy, r, threshold) {
        var x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(gimg.width - 1, Math.ceil(cx + r));
        var y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(gimg.height - 1, Math.ceil(cy + r));
        var dark = 0, total = 0, rr = r * r;
        for (var y = y0; y <= y1; y++) {
            for (var x = x0; x <= x1; x++) {
                var dx = x - cx, dy = y - cy;
                if (dx * dx + dy * dy > rr) continue;
                total++;
                if (gimg.data[y * gimg.width + x] <= threshold) dark++;
            }
        }
        return total ? dark / total : 0;
    }

    function bandsOf(cells, yGap) {
        var sorted = cells.slice().sort(function(a, b) { return a.cy - b.cy; });
        var bands = [], cur = [], i;
        for (i = 0; i < sorted.length; i++) {
            if (cur.length === 0 || sorted[i].cy - cur[cur.length - 1].cy <= yGap) cur.push(sorted[i]);
            else { bands.push(cur); cur = [sorted[i]]; }
        }
        if (cur.length) bands.push(cur);
        var out = [];
        for (i = 0; i < bands.length; i++) {
            var sum = 0;
            for (var j = 0; j < bands[i].length; j++) sum += bands[i][j].cy;
            out.push({ cy: sum / bands[i].length, cells: bands[i] });
        }
        return out;
    }

    function groupByX(cells, gap) {
        var sorted = cells.slice().sort(function(a, b) { return a.cx - b.cx; });
        var groups = [], cur = [];
        for (var i = 0; i < sorted.length; i++) {
            if (cur.length === 0 || sorted[i].cx - cur[cur.length - 1].cx <= gap) cur.push(sorted[i]);
            else { groups.push(cur); cur = [sorted[i]]; }
        }
        if (cur.length) groups.push(cur);
        return groups;
    }

    // Shared with the sheet builder (ui.js): column-major blocks, up to
    // 5 columns x 8 rows, second block for 41-60 questions.
    function gridLayout(qCount) {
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

    // Per-option (A..D) median x for one column, taken from its intact
    // groups. Used to rebuild a slot whose group never formed.
    function columnSlotX(col) {
        var slots = [[], [], [], []], i, k;
        for (i = 0; i < col.length; i++) {
            var cs = col[i].cells.slice().sort(function (a, b) { return a.cx - b.cx; });
            if (cs.length !== 4) continue;
            for (k = 0; k < 4; k++) slots[k].push(cs[k].cx);
        }
        var out = [];
        for (k = 0; k < 4; k++) {
            if (!slots[k].length) return null;
            slots[k].sort(function (a, b) { return a - b; });
            out.push(slots[k][Math.floor(slots[k].length / 2)]);
        }
        return out;
    }

    // Nearest detected bubble to a lattice point, or the point itself.
    // Windows are half the option pitch (~44/2) and half the row pitch
    // (~64/2) so a neighbouring option or row can never be grabbed, while
    // the ~10-18px upward bias of a merged row cell still resolves.
    // "snapped" tells the caller whether a real bubble was found: an
    // unsnapped result is a pure lattice estimate, which is what the
    // confidence logic needs to decide if a rebuild is trustworthy.
    function snapCell(qCells, px, py) {
        var best = null, bd = 1e9, i, c, dx, dy, d;
        for (i = 0; i < qCells.length; i++) {
            c = qCells[i];
            dx = c.cx - px;
            dy = c.cy - py;
            if (dx > 20 || dx < -20 || dy > 24 || dy < -24) continue;
            d = dx * dx + dy * dy;
            if (d < bd) { bd = d; best = c; }
        }
        return best ? { cx: best.cx, cy: best.cy, snapped: true }
                    : { cx: px, cy: py, snapped: false };
    }

    // Resolve every (block, column, row) slot against the page-wide row
    // lattice. Returns { covered, rebuilt, missing }. A slot whose group
    // never formed is rebuilt from the column's per-option median x at the
    // lattice row's y, which recovers questions whose bubble rings
    // fragmented into sub-16px arcs instead of shifting every question
    // below them in the column. The rebuilt point is then snapped to a
    // detected bubble when one sits there: merged cells bias the row
    // mean upwards by ~10-18px, enough to push the sample disc half off
    // a filled bubble and drop it below the shading threshold. Each
    // rebuilt option that found no bubble to snap onto sets its bit in
    // estMask[qi], so read() can tell which answers rest on a pure
    // lattice estimate.
    function latticeMap(rect, layout, columns, rowC, qCells, qCount, cutoff, cellsQ, estMask) {
        var covered = 0, rebuilt = 0, missing = 0;
        var i, k, bi, bj;
        var gaps = [];
        for (i = 1; i < rowC.length; i++) gaps.push(rowC[i].center - rowC[i - 1].center);
        var pitch = 0;
        if (gaps.length) {
            gaps.sort(function (a, b) { return a - b; });
            pitch = gaps[Math.floor(gaps.length / 2)];
        }
        var tol = Math.max(12, Math.min(25, pitch * 0.45));
        var rowOff = 0;
        for (bi = 0; bi < layout.blocks.length; bi++) {
            var blk = layout.blocks[bi];
            for (bj = 0; bj < blk.cols; bj++) {
                var expLen = blk.count - bj * blk.rows;
                if (expLen > blk.rows) expLen = blk.rows;
                if (expLen <= 0) continue;
                var col = columns[bj] || null;
                var slotX = null;
                for (k = 0; k < expLen; k++) {
                    var qi = blk.start + bj * blk.rows + k;
                    if (qi >= qCount) continue;
                    var ry = rowC[rowOff + k].center;
                    var grp = null;
                    if (col) {
                        for (i = 0; i < col.length; i++) {
                            if (Math.abs(col[i].cy - ry) <= tol) { grp = col[i]; break; }
                        }
                    }
                    if (!grp && col) {
                        if (!slotX) slotX = columnSlotX(col);
                        if (slotX) {
                            grp = { cells: [], cx: 0, cy: ry };
                            for (i = 0; i < 4; i++) {
                                var sp = snapCell(qCells, slotX[i], ry);
                                if (!sp.snapped) estMask[qi] |= 1 << i;
                                grp.cells.push(sp);
                            }
                            rebuilt++;
                        }
                    }
                    if (!grp) { missing++; continue; }
                    var gr4 = [];
                    for (i = 0; i < 4; i++) {
                        gr4.push(sampleRatio(rect, grp.cells[i].cx, grp.cells[i].cy, 11, cutoff));
                    }
                    cellsQ[qi] = gr4;
                    covered++;
                }
            }
            rowOff += blk.rows;
        }
        return { covered: covered, rebuilt: rebuilt, missing: missing };
    }

    /* ---- table-border fallback (pages with no corner squares) ---- */

    // Canonical answer-grid geometry on the 1240x1754 rectified page,
    // measured from the printed template: the first cell border sits at
    // y=704, the grid is centred on the page, and each dashed cell is
    // 213.35x57.4px with 7.81x6.25px gutters (the CSS 5px/4px gaps at
    // 150dpi). Header height above the grid is fixed by the template, so
    // GRID_TOP holds for every qCount.
    var GRID_TOP = 704;
    var GRID_MIDX = 620;
    var CELL_W = 213.35, GAP_W = 7.8125;
    var CELL_H = 57.4, GAP_H = 6.25;

    // Canonical box of layout block 1: the longest dashed-cell run, which
    // is the block findTableQuad locks onto.
    function gridBox(layout) {
        var blk = layout && layout.blocks && layout.blocks[0];
        if (!blk) return null;
        var w = blk.cols * CELL_W + (blk.cols - 1) * GAP_W;
        var h = blk.rows * CELL_H + (blk.rows - 1) * GAP_H;
        return { x0: GRID_MIDX - w / 2, y0: GRID_TOP, x1: GRID_MIDX + w / 2, y1: GRID_TOP + h };
    }

    // Every MCQ cell prints with a dashed border, so a photocopy that
    // loses its corner squares still exposes the answer grid as a
    // lattice of horizontal rules at a fixed half-cell pitch. This
    // collects the rules below the header, slides a window of exactly
    // "expect" of them over every evenly spaced run and keeps the window
    // whose spacing is most uniform, then fits its four boundary lines
    // and returns their corners as TL, TR, BR, BL. The real grid is a
    // long stretch of near-equal gaps; any window straying into the
    // header text or across the gap between the two blocks carries a
    // large outlier and loses, so the structural count (2 rules per cell
    // row, +1 where the shared border between stacked cells merges into
    // one) is enforced by construction rather than by a run-length gate
    // that a split or over-long run would fail. Full-width solid rules
    // never enter the candidate set, so they cannot be mistaken for it.
    function findTableQuad(gimg, expect) {
        if (!expect || expect < 3) return null;
        var W = gimg.width, H = gimg.height;
        var t = Math.min(otsu(gimg.data), 175);
        var y0 = Math.floor(H * 0.24), y, x, i, j;
        var lo = W * 0.08, hi = W * 0.45;
        var cand = [];
        for (y = y0; y < H; y++) {
            var c = 0;
            for (x = 0; x < W; x++) if (gimg.data[y * W + x] <= t) c++;
            if (c >= lo && c <= hi) cand.push(y);
        }
        var lines = [], cur = [];
        for (i = 0; i < cand.length; i++) {
            if (!cur.length || cand[i] - cur[cur.length - 1] <= 4) cur.push(cand[i]);
            else { lines.push(cur); cur = [cand[i]]; }
        }
        if (cur.length) lines.push(cur);
        if (lines.length < 6) return null;
        var ys = [];
        for (i = 0; i < lines.length; i++) {
            var sum = 0;
            for (j = 0; j < lines[i].length; j++) sum += lines[i][j];
            ys.push(sum / lines[i].length);
        }
        // Median of the small gaps is the grid's half-cell pitch: the
        // grid contributes one gap per cell boundary while header runs
        // contribute only a handful, so their larger gaps cannot skew it.
        var gaps = [];
        for (i = 1; i < ys.length; i++) {
            var gp = ys[i] - ys[i - 1];
            if (gp <= H * 0.05) gaps.push(gp);
        }
        if (!gaps.length) return null;
        gaps.sort(function(a, b) { return a - b; });
        var half = gaps[Math.floor(gaps.length / 2)];
        if (half < 4) return null;
        // A dashed border sampled at two nearby rows survives the 4px
        // grouping as a spurious pair 5-9px apart; merging anything
        // closer than 0.4 pitches restores the uniform lattice the
        // window search below needs.
        var mys = [], mrows = [];
        for (i = 0; i < ys.length; i++) {
            if (mys.length && ys[i] - mys[mys.length - 1] <= half * 0.4) {
                var ln = mrows[mrows.length - 1].length;
                mys[mys.length - 1] = (mys[mys.length - 1] * ln + ys[i] * lines[i].length) / (ln + lines[i].length);
                mrows[mrows.length - 1] = mrows[mrows.length - 1].concat(lines[i]);
            } else {
                mys.push(ys[i]);
                mrows.push(lines[i]);
            }
        }
        if (mys.length < expect) return null;
        // Slide a window of exactly "expect" rules over the merged list
        // and keep the most uniformly spaced one. The real grid's gaps
        // all sit at the pitch, so its score is near zero, while any
        // window that reaches into the header text, across the block
        // gap or into the footer carries at least one large outlier.
        // The gap bounds admit a single missed rule (2x pitch) while
        // still keeping adjacent structures out of the window. Pass 1
        // additionally demands that the window be isolated by gaps of
        // 1.5 pitches on both sides - the grid block always is - and
        // pass 2 relaxes that only if nothing qualified, so a stray
        // banner line close above the grid cannot hide the real one.
        var wA = -1, wScore = 0, pass;
        for (pass = 0; pass < 2 && wA < 0; pass++) {
            for (i = 0; i + expect <= mys.length; i++) {
                if (pass === 0) {
                    if (i > 0 && mys[i] - mys[i - 1] <= half * 1.5) continue;
                    if (i + expect < mys.length && mys[i + expect] - mys[i + expect - 1] <= half * 1.5) continue;
                }
                var sc = 0, ok = true;
                for (j = 1; j < expect; j++) {
                    var dg = mys[i + j] - mys[i + j - 1];
                    if (dg < half * 0.35 || dg > half * 2.2) { ok = false; break; }
                    sc += Math.abs(dg - half);
                }
                if (!ok) continue;
                if (sc / (expect - 1) > half * 0.25) continue;
                if (wA < 0 || sc < wScore) { wA = i; wScore = sc; }
            }
        }
        if (wA < 0) return null;
        // Fit the grid's four boundary lines: the rule slope y = a*x + b
        // is pooled over both endpoints of every rule for a long lever
        // arm, while the left/right edges get their own fits so slight
        // keystoning still maps to a rectangle. Only the winning
        // window's rules are scanned for their x extents. A rule that
        // only inked across part of its width (a faint patch in the
        // scan) reports a false edge and would shear the whole warp, so
        // the fits use only the rules whose extents agree with the
        // median span of the window.
        var x0s = [], x1s = [], ysw = [];
        for (i = 0; i < expect; i++) {
            var rows = mrows[wA + i];
            var mn = W, mx = -1;
            for (j = 0; j < rows.length; j++) {
                var yy = rows[j];
                for (x = 0; x < W; x++) {
                    if (gimg.data[yy * W + x] <= t) { if (x < mn) mn = x; if (x > mx) mx = x; }
                }
            }
            if (mn > mx) return null;
            x0s.push(mn); x1s.push(mx); ysw.push(mys[wA + i]);
        }
        var s0 = x0s.slice().sort(function(p, q) { return p - q; });
        var s1 = x1s.slice().sort(function(p, q) { return p - q; });
        var tol = W * 0.04, use = [];
        for (i = 0; i < expect; i++) {
            if (Math.abs(x0s[i] - s0[expect >> 1]) <= tol &&
                Math.abs(x1s[i] - s1[expect >> 1]) <= tol) use.push(i);
        }
        if (use.length < 4 || use.length * 2 < expect) return null;
        var nH = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
        var nL = 0, ly = 0, lx0 = 0, lyy = 0, lyx0 = 0;
        var nR = 0, ry = 0, rx1 = 0, ryy = 0, ryx1 = 0;
        for (i = 0; i < use.length; i++) {
            var mn2 = x0s[use[i]], mx2 = x1s[use[i]], wy = ysw[use[i]];
            sx += mn2 + mx2; sy += 2 * wy;
            sxx += mn2 * mn2 + mx2 * mx2; sxy += (mn2 + mx2) * wy;
            nH += 2;
            ly += wy; lx0 += mn2; lyy += wy * wy; lyx0 += wy * mn2;
            ry += wy; rx1 += mx2; ryy += wy * wy; ryx1 += wy * mx2;
            nL++; nR++;
        }
        var detH = nH * sxx - sx * sx;
        var detL = nL * lyy - ly * ly;
        var detR = nR * ryy - ry * ry;
        if (!detH || !detL || !detR) return null;
        var a = (nH * sxy - sx * sy) / detH;
        var cL = (nL * lyx0 - ly * lx0) / detL;
        var dL = (lx0 - cL * ly) / nL;
        var cR = (nR * ryx1 - ry * rx1) / detR;
        var dR = (rx1 - cR * ry) / nR;
        var myT = ysw[0], myB = ysw[expect - 1];
        var bT = myT - a * (cL * myT + dL + cR * myT + dR) / 2;
        var bB = myB - a * (cL * myB + dL + cR * myB + dR) / 2;
        // Intersect y = a*x + b with x = c*y + d for each corner.
        function isect(b, c, d) {
            var den = 1 - a * c;
            if (Math.abs(den) < 1e-9) return null;
            var ix = (c * b + d) / den;
            return { x: ix, y: a * ix + b };
        }
        var tl = isect(bT, cL, dL), tr = isect(bT, cR, dR);
        var bl = isect(bB, cL, dL), br = isect(bB, cR, dR);
        if (!tl || !tr || !bl || !br) return null;
        var quad = [tl, tr, br, bl], pi;
        for (pi = 0; pi < 4; pi++) {
            if (quad[pi].x < -W * 0.05 || quad[pi].x > W * 1.05 ||
                quad[pi].y < -H * 0.05 || quad[pi].y > H * 1.05) return null;
        }
        var qw = (tr.x - tl.x + br.x - bl.x) / 2;
        var qh = (bl.y - tl.y + br.y - tr.y) / 2;
        if (qw < W * 0.1 || qh < H * 0.1) return null;
        return quad;
    }

    // The detected quad must have the shape of the canonical box it is
    // warped onto, or the run detector locked onto something that is not
    // this sheet's answer grid. The upper bound also rejects a run that
    // lost its lower half, which would otherwise warp at double scale.
    function quadMatchesBox(quad, box) {
        var w = (quad[1].x - quad[0].x + quad[2].x - quad[3].x) / 2;
        var h = (quad[3].y - quad[0].y + quad[2].y - quad[1].y) / 2;
        if (w <= 0 || h <= 0) return false;
        var r = (w / h) / ((box.x1 - box.x0) / (box.y1 - box.y0));
        return r >= 0.55 && r <= 1.85;
    }

    function read(img, opts) {
        opts = opts || {};
        var qCount = opts.qCount | 0;
        var labels = opts.labels && opts.labels.length ? opts.labels : ["A"];
        var letters = opts.optionLetters || "ABCD";
        var outW = 1240, outH = 1754, m = 48;
        var warnings = [], result;
        if (!img || !img.data || qCount <= 0) {
            return { ok: false, warnings: ["no-input"], answers: [], roll: [], versionIndex: -1, ratios: [] };
        }
        var g0 = toGray(img);
        var layout = gridLayout(qCount);
        var corners = findCornerSquares(g0);
        var rect = null;
        if (corners) rect = rectify(g0, corners, outW, outH, m);
        if (!rect) {
            // Corner squares missing or unusable: rebuild the page from
            // the dashed MCQ-cell borders instead. Warping the grid's
            // canonical box onto the detected quad puts it exactly where
            // corner rectification would have, so gridCut, the size
            // filters and the row lattice all keep working. A page read
            // this way is honest about being reconstructed.
            var blk0 = layout.blocks[0];
            var quad = findTableQuad(g0, blk0 ? 2 * blk0.rows + 1 : 0);
            var box = gridBox(layout);
            if (quad && box && quadMatchesBox(quad, box)) {
                var from = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 },
                            { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }];
                rect = warp(g0, from, quad, outW, outH);
            }
            if (rect) warnings.push("table-fallback");
            else warnings.push("corners-not-found");
        }
        if (!rect) rect = g0;

        var t = otsu(rect.data);
        // Otsu is this scan's true ink/paper split (measured 155-163 on
        // the CamScanner sheets). The old hard 130 cap sliced through
        // the faint printed bubble rings, fracturing them into arcs too
        // small for the 16px mark filter, so whole questions came back
        // blank. The cap now only guards against pathological all-gray
        // pages, and cutoff never exceeds Otsu itself.
        var cutoff = Math.min(t, 175);
        var comps = components(rect.data, rect.width, rect.height, cutoff);
        var mark = [], i, c;
        for (i = 0; i < comps.length; i++) {
            c = comps[i];
            var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
            if (bw < 16 || bw > 60 || bh < 16 || bh > 60) continue;
            if (c.area < 12) continue;
            mark.push(c);
        }
        var cells = mergeCells(mark, 24);
        // Header/question split. The header holds the school/title rows,
        // the legend (top-right), the version row (~0.135H), the
        // Time/Marks row and the handwritten Roll No. row (~0.19H-0.22H,
        // five empty boxes, never scanner-read), then the instruction
        // and banner rows (through ~0.29H); the answer grid starts
        // ~0.31H. The cut sits between banner and grid so header marks
        // are never treated as question cells; banner/word boxes
        // straddling the cut are already dropped by the 60px size filter.
        var gridCut = rect.height * 0.30;
        var headerCells = [], qCells = [];
        for (i = 0; i < cells.length; i++) {
            if (cells[i].cy < gridCut) headerCells.push(cells[i]);
            else qCells.push(cells[i]);
        }

        // Question groups: band cells by row (rectification has already
        // removed tilt), then x-group each row. Number labels and
        // banner/instruction glyphs are dropped by the >=20px size filter.
        var rowBands = bandsOf(qCells, 20);
        var groups = [], gi, k;
        for (i = 0; i < rowBands.length; i++) {
            var xGroups = groupByX(rowBands[i].cells, 60);
            for (var xi = 0; xi < xGroups.length; xi++) {
                var gc = [];
                for (gi = 0; gi < xGroups[xi].length; gi++) {
                    var cc = xGroups[xi][gi];
                    var cbw = cc.x1 - cc.x0 + 1, cbh = cc.y1 - cc.y0 + 1;
                    if (cbw >= 20 && cbh >= 20) gc.push(cc);
                }
                if (gc.length === 4) {
                    var gsumx = 0, gsumy = 0;
                    for (k = 0; k < 4; k++) { gsumx += gc[k].cx; gsumy += gc[k].cy; }
                    groups.push({ cells: gc, cx: gsumx / 4, cy: gsumy / 4 });
                }
            }
        }

        // Map groups to gridLayout blocks. Preferred path: a page-wide row
        // lattice. Rectification has already removed tilt, so one printed
        // row shares a single y across every column; clustering all group
        // centres on y recovers that lattice, and each (block, column, row)
        // slot resolves to the nearest lattice row. A slot whose group never
        // formed (a faint ring fragmented below the size filter) is rebuilt
        // from the column's per-option median x at the row's y, so one broken
        // bubble can no longer shift every question below it in the column.
        // The old gap-segment indexing stays as a fallback for sheets whose
        // rows are too uneven to lattice.
        var cellsQ = [], estMask = [], mismatch = false, covered = 0;
        for (i = 0; i < qCount; i++) { cellsQ.push(null); estMask.push(0); }
        if (groups.length) {
            var gxs = [], gys = [];
            for (i = 0; i < groups.length; i++) { gxs.push(groups[i].cx); gys.push(groups[i].cy); }
            var colC = cluster1d(gxs, 150);
            var columns = [];
            for (i = 0; i < colC.length; i++) columns.push(null);
            for (i = 0; i < groups.length; i++) {
                var bestCol = 0, bestDx = 1e9;
                for (var ci = 0; ci < colC.length; ci++) {
                    var dxg = Math.abs(groups[i].cx - colC[ci].center);
                    if (dxg < bestDx) { bestDx = dxg; bestCol = ci; }
                }
                if (!columns[bestCol]) columns[bestCol] = [];
                columns[bestCol].push(groups[i]);
            }
            var block0Cols = layout.blocks[0] ? layout.blocks[0].cols : 0;
            if (columns.length !== block0Cols) mismatch = true;
            var totalRows = 0;
            for (i = 0; i < layout.blocks.length; i++) totalRows += layout.blocks[i].rows;
            var rowC = cluster1d(gys, 25);
            if (columns.length === block0Cols && rowC.length === totalRows) {
                var lm = latticeMap(rect, layout, columns, rowC, qCells, qCount, cutoff, cellsQ, estMask);
                covered += lm.covered;
                if (lm.missing) mismatch = true;
            } else {
                for (var bi = 0; bi < layout.blocks.length; bi++) {
                    var blk = layout.blocks[bi];
                    for (var bj = 0; bj < blk.cols; bj++) {
                        var col = columns[bj];
                        var seg = null;
                        if (col) {
                            col.sort(function(a, b) { return a.cy - b.cy; });
                            var segs = [], curSeg = [];
                            for (k = 0; k < col.length; k++) {
                                if (curSeg.length === 0 || col[k].cy - curSeg[curSeg.length - 1].cy <= 68) curSeg.push(col[k]);
                                else { segs.push(curSeg); curSeg = [col[k]]; }
                            }
                            if (curSeg.length) segs.push(curSeg);
                            seg = segs[bi];
                        }
                        var expLen = blk.count - bj * blk.rows;
                        if (expLen > blk.rows) expLen = blk.rows;
                        if (!seg) { if (expLen > 0) mismatch = true; continue; }
                        if (seg.length !== expLen) mismatch = true;
                        for (k = 0; k < seg.length; k++) {
                            var qi = blk.start + bj * blk.rows + k;
                            if (qi >= qCount) continue;
                            var gr4 = [];
                            for (var qj = 0; qj < 4; qj++) gr4.push(sampleRatio(rect, seg[k].cells[qj].cx, seg[k].cells[qj].cy, 11, cutoff));
                            cellsQ[qi] = gr4;
                            covered++;
                        }
                    }
                }
            }
            if (mismatch) warnings.push("row-count-mismatch");
            if (covered < qCount) warnings.push("order-assumed");
        } else {
            warnings.push("grid-not-found");
        }

        // Version row: only bubble-sized header cells (>=20px both sides,
        // so instruction/banner/roll-label text and word clusters never
        // qualify) in the band window 0.12H-0.17H (measured version
        // bubble cy ~0.135H) AND left of 0.8W. The x-filter excludes the
        // top-right legend guide boxes, whose row bottom (~0.1255H)
        // overlaps the window, so they can never enter the tie-break;
        // the Time/Marks row sits below the window and the handwritten
        // roll boxes (~0.19H-0.22H) are far below it. The band whose
        // cell count is closest to the number of version labels wins.
        var versionCells = [];
        if (headerCells.length) {
            var vCand = [];
            for (i = 0; i < headerCells.length; i++) {
                var hc = headerCells[i];
                var hw = hc.x1 - hc.x0 + 1, hh = hc.y1 - hc.y0 + 1;
                if (hw >= 20 && hh >= 20 && hc.cx < rect.width * 0.8 &&
                    hc.cy >= rect.height * 0.12 && hc.cy <= rect.height * 0.17) vCand.push(hc);
            }
            var hBands = bandsOf(vCand, 13);
            var bestBand = null, bestDiff = 1e9, bestX = -1;
            for (i = 0; i < hBands.length; i++) {
                var hDiff = Math.abs(hBands[i].cells.length - labels.length);
                var hX = 0, hj;
                for (hj = 0; hj < hBands[i].cells.length; hj++) hX += hBands[i].cells[hj].cx;
                hX = hX / hBands[i].cells.length;
                // Closest count wins; on a count tie the RIGHTMOST band
                // wins - the version box is the only bubble-sized mark
                // left of 0.8W in the window (legend excluded by x, roll
                // boxes below it), so any competing band would sit to
                // its left anyway.
                if (hDiff < bestDiff || (hDiff === bestDiff && hX > bestX)) {
                    bestDiff = hDiff; bestX = hX; bestBand = hBands[i];
                }
            }
            if (bestBand) versionCells = bestBand.cells.slice().sort(function(a, b) { return a.cx - b.cx; });
        }

        var allRatios = [];
        for (i = 0; i < cellsQ.length; i++) {
            if (!cellsQ[i]) continue;
            for (var ri = 0; ri < cellsQ[i].length; ri++) allRatios.push(cellsQ[i][ri]);
        }
        var vRatios = [];
        for (i = 0; i < versionCells.length; i++) vRatios.push(sampleRatio(rect, versionCells[i].cx, versionCells[i].cy, 11, cutoff));
        for (i = 0; i < vRatios.length; i++) allRatios.push(vRatios[i]);
        var ratioThreshold = 0.35;
        if (allRatios.length >= 6) {
            var scaled = new Uint8Array(allRatios.length);
            for (i = 0; i < allRatios.length; i++) scaled[i] = Math.min(255, allRatios[i] * 255);
            var thr = otsu(scaled) / 255;
            ratioThreshold = Math.max(thr, 0.35);
        }

        var answers = [], ratiosOut = [], estAnswered = false;
        if (groups.length) {
            for (i = 0; i < qCount; i++) {
                var gr = cellsQ[i];
                if (!gr) { answers.push(null); ratiosOut.push([0, 0, 0, 0]); continue; }
                var maxR = -1, maxI = -1, shaded = 0;
                for (var qj = 0; qj < 4; qj++) {
                    if (gr[qj] > maxR) { maxR = gr[qj]; maxI = qj; }
                    if (gr[qj] >= ratioThreshold) shaded++;
                }
                var letter = (shaded >= 1 && maxI >= 0 && maxR >= ratioThreshold) ? letters.charAt(maxI) : null;
                if (letter !== null && (estMask[i] & (1 << maxI))) estAnswered = true;
                answers.push(letter);
                ratiosOut.push(gr);
            }
        }

        // Only an answer that rests on an estimated sample matters here:
        // a snapped rebuild option reads exactly like an intact group,
        // and an unsnapped one found no bubble at all, so empty options
        // stay empty either way. Warning only when the option that
        // decided the answer was itself a guess keeps pages where the
        // filled bubble was detected - even beside estimated empties - at
        // high confidence, while still flagging a guess that graded a
        // question.
        if (estAnswered) warnings.push("partial-grid");

        var versionIndex = -1;
        if (versionCells.length && vRatios.length) {
            var vs = -1, vr = -1;
            for (i = 0; i < vRatios.length; i++) if (vRatios[i] >= ratioThreshold && vRatios[i] > vr) { vr = vRatios[i]; vs = i; }
            if (vs >= 0) versionIndex = vs;
            else if (labels.length === 1) versionIndex = 0;
        } else if (labels.length === 1) versionIndex = 0;

        var gridOk = groups.length > 0 && answers.length === qCount;
        var confident = gridOk && !warnings.length;
        result = {
            ok: gridOk,
            rectified: !!corners,
            answers: answers,
            ratios: ratiosOut,
            roll: [],
            rollString: "",
            versionIndex: versionIndex,
            version: versionIndex >= 0 && versionIndex < labels.length ? labels[versionIndex] : "",
            threshold: ratioThreshold,
            warnings: warnings,
            confidence: confident ? "high" : "low"
        };
        return result;
    }

    return {
        toGray: toGray,
        otsu: otsu,
        components: components,
        findCornerSquares: findCornerSquares,
        gaussSolve: gaussSolve,
        homography: homography,
        rectify: rectify,
        cluster1d: cluster1d,
        sampleRatio: sampleRatio,
        gridLayout: gridLayout,
        read: read
    };
})();
