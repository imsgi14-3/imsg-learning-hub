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

    return {
        toGray: toGray,
        otsu: otsu,
        components: components,
        findCornerSquares: findCornerSquares,
        gaussSolve: gaussSolve,
        homography: homography,
        rectify: rectify,
        cluster1d: cluster1d,
        sampleRatio: sampleRatio
    };
})();
