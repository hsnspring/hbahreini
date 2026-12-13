/**
 * Cosmic Dot & Wireframe Background
 * Inspired by minimalist 3D line/dot scenes:
 * Top (0% scroll): 3D Dotted/Wireframe Earth
 * Middle (20–80% scroll): Sweeping Milky Way star-dust & constellation trajectory lines
 * Bottom (100% scroll): 3D Radiant Wireframe & Dotted Sun
 */
(() => {
  const mainCanvas = document.getElementById("scene-main");
  const bloomCanvas = document.getElementById("scene-bloom");
  if (!mainCanvas || !bloomCanvas) return;

  const ctx = mainCanvas.getContext("2d");
  const bCtx = bloomCanvas.getContext("2d");
  if (!ctx || !bCtx) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let width = 0;
  let height = 0;
  let dpr = 1;
  let isLightMode = false;
  let scrollTarget = 0;
  let scrollSmooth = 0;
  let scrollVel = 0;
  let pointerX = 0;
  let pointerY = 0;
  let targetPointerX = 0;
  let targetPointerY = 0;
  let rafId = 0;
  let lastTime = performance.now();

  // Deterministic pseudo-random helper so star layout stays stable
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rand = mulberry32(20260803);

  // 1. Deep background sky stars (crisp 1px-1.6px dots)
  const skyStars = Array.from({ length: 170 }, () => ({
    x: rand(),
    y: rand(),
    size: rand() < 0.84 ? 1.05 : 1.75,
    alpha: 0.16 + rand() * 0.45,
    phase: rand() * Math.PI * 2,
    speed: 0.4 + rand() * 0.9
  }));

  // 2. Milky Way river of dots & constellation nodes flowing from Earth (top) -> Sun (bottom)
  const milkyWayDots = Array.from({ length: 240 }, (_, i) => {
    const t = i / 239; // 0 = near Earth, 1 = near Sun
    // S-curve spine across the viewport
    const spread = (0.06 + Math.sin(t * Math.PI) * 0.15) * (rand() * 2 - 1);
    const z = (rand() * 2 - 1) * 0.6;
    return {
      t,
      spread,
      z,
      size: 0.9 + rand() * 1.9,
      alpha: 0.22 + rand() * 0.58,
      drift: rand() * Math.PI * 2,
      isNode: i % 9 === 0 // select nodes for fine connecting lines
    };
  });

  // 3. Earth 3D sphere points (dotted continents + orbital satellites)
  const earthDots = Array.from({ length: 130 }, () => {
    const u = rand() * 2 - 1;
    const phi = Math.acos(u);
    const theta = rand() * Math.PI * 2;
    return {
      phi,
      theta,
      size: 1.0 + rand() * 1.2,
      isLand: Math.sin(theta * 2.3 + phi * 1.7) + Math.cos(theta * 3.1 - phi * 2.2) > 0.35
    };
  });

  // 4. Sun 3D corona dots & rays
  const sunCoronaDots = Array.from({ length: 110 }, () => {
    const angle = rand() * Math.PI * 2;
    const radiusMul = 1.08 + rand() * 0.85;
    return {
      angle,
      radiusMul,
      size: 1.0 + rand() * 1.7,
      alpha: 0.2 + rand() * 0.55,
      speed: (rand() - 0.5) * 0.18
    };
  });

  function checkTheme() {
    const explicit = document.documentElement.getAttribute("data-theme");
    if (explicit === "light") {
      isLightMode = true;
    } else if (explicit === "dark") {
      isLightMode = false;
    } else {
      isLightMode = false; // Default to cosmic dark theme
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    mainCanvas.width = Math.floor(width * dpr);
    mainCanvas.height = Math.floor(height * dpr);
    mainCanvas.style.width = `${width}px`;
    mainCanvas.style.height = `${height}px`;

    // 1/3 resolution bloom canvas for soft glow like canvural.site
    bloomCanvas.width = Math.max(1, Math.floor((width * dpr) / 3));
    bloomCanvas.height = Math.max(1, Math.floor((height * dpr) / 3));
    bloomCanvas.style.width = `${width}px`;
    bloomCanvas.style.height = `${height}px`;

    updateScrollTarget();
    if (reducedMotion.matches) render(performance.now());
  }

  function updateScrollTarget() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollTarget = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function mixRgb(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
  }

  function rgba(c, a) {
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a.toFixed(3)})`;
  }

  // Spine function for Milky Way path in normalized viewport coords (0..1)
  function milkyWaySpine(t, scrollOffset) {
    const isNarrow = width < 720;
    const xBase = isNarrow
      ? 0.72 - t * 0.44 + Math.sin(t * Math.PI * 1.6) * 0.14
      : 0.78 - t * 0.56 + Math.sin(t * Math.PI * 1.35) * 0.14;
    // Vertical span spans ~2.35 viewports, shifted by scrollSmooth
    const totalSpan = height * 2.25;
    const y = height * 0.18 + t * totalSpan - scrollOffset * (totalSpan - height * 0.62);
    return { x: xBase * width, y };
  }

  // Draw 3D wireframe + dotted Earth
  function drawEarth(cx, cy, radius, time, alphaScale) {
    if (cy + radius * 1.6 < 0 || cy - radius * 1.6 > height || alphaScale <= 0.01) return;

    const rotY = time * 0.16 + pointerX * 0.35;
    const tiltX = 0.32 + pointerY * 0.18;
    const cosTilt = Math.cos(tiltX);
    const sinTilt = Math.sin(tiltX);

    const lineCol = isLightMode ? [29, 78, 216] : [56, 189, 248];
    const landCol = isLightMode ? [13, 148, 136] : [80, 240, 170];
    const gridCol = isLightMode ? [59, 130, 246] : [118, 124, 255];

    ctx.lineWidth = Math.max(0.85, dpr * 0.65);

    // Subtle outer atmosphere ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.08, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(lineCol, (isLightMode ? 0.14 : 0.22) * alphaScale);
    ctx.stroke();

    // Tilted orbital trajectory ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.38);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.55, radius * 0.38, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(gridCol, (isLightMode ? 0.14 : 0.24) * alphaScale);
    ctx.stroke();

    // Small orbiting satellite dot
    const satAngle = time * 0.45;
    const sx = Math.cos(satAngle) * radius * 1.55;
    const sy = Math.sin(satAngle) * radius * 0.38;
    ctx.fillStyle = rgba(lineCol, (isLightMode ? 0.55 : 0.9) * alphaScale);
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4 * dpr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Latitude wireframe rings
    const latCount = 7;
    for (let i = 1; i < latCount; i++) {
      const lat = -Math.PI / 2 + (i / latCount) * Math.PI;
      const rLat = Math.cos(lat) * radius;
      const yLat = Math.sin(lat) * radius;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= 40; s++) {
        const lon = (s / 40) * Math.PI * 2 + rotY;
        const x3 = Math.cos(lon) * rLat;
        const z3 = Math.sin(lon) * rLat;
        const y2 = yLat * cosTilt - z3 * sinTilt;
        const z2 = yLat * sinTilt + z3 * cosTilt;
        if (z2 > -radius * 0.25) {
          if (!started) {
            ctx.moveTo(cx + x3, cy + y2);
            started = true;
          } else {
            ctx.lineTo(cx + x3, cy + y2);
          }
        } else {
          started = false;
        }
      }
      ctx.strokeStyle = rgba(lineCol, (isLightMode ? 0.13 : 0.2) * alphaScale);
      ctx.stroke();
    }

    // Longitude wireframe meridians
    const lonCount = 10;
    for (let j = 0; j < lonCount; j++) {
      const lon = (j / lonCount) * Math.PI * 2 + rotY;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= 32; s++) {
        const lat = -Math.PI / 2 + (s / 32) * Math.PI;
        const rLat = Math.cos(lat) * radius;
        const yLat = Math.sin(lat) * radius;
        const x3 = Math.cos(lon) * rLat;
        const z3 = Math.sin(lon) * rLat;
        const y2 = yLat * cosTilt - z3 * sinTilt;
        const z2 = yLat * sinTilt + z3 * cosTilt;
        if (z2 > -radius * 0.2) {
          if (!started) {
            ctx.moveTo(cx + x3, cy + y2);
            started = true;
          } else {
            ctx.lineTo(cx + x3, cy + y2);
          }
        } else {
          started = false;
        }
      }
      ctx.strokeStyle = rgba(gridCol, (isLightMode ? 0.11 : 0.18) * alphaScale);
      ctx.stroke();
    }

    // Dotted surface points on Earth
    for (const pt of earthDots) {
      const lon = pt.theta + rotY;
      const rLat = Math.sin(pt.phi) * radius;
      const yLat = Math.cos(pt.phi) * radius;
      const x3 = Math.cos(lon) * rLat;
      const z3 = Math.sin(lon) * rLat;
      const y2 = yLat * cosTilt - z3 * sinTilt;
      const z2 = yLat * sinTilt + z3 * cosTilt;
      if (z2 < 0) continue;

      const depthAlpha = 0.25 + (z2 / radius) * 0.65;
      const col = pt.isLand ? landCol : lineCol;
      ctx.fillStyle = rgba(col, depthAlpha * (isLightMode ? 0.55 : 0.85) * alphaScale);
      const sz = pt.size * dpr;
      ctx.fillRect(cx + x3 - sz * 0.5, cy + y2 - sz * 0.5, sz, sz);
    }
  }

  // Draw 3D wireframe & dotted radiant Sun
  function drawSun(cx, cy, radius, time, alphaScale) {
    if (cy + radius * 2.2 < 0 || cy - radius * 2.2 > height || alphaScale <= 0.01) return;

    const gold = isLightMode ? [217, 119, 6] : [255, 206, 120];
    const peach = isLightMode ? [234, 88, 12] : [255, 160, 96];

    // Soft core radial glow
    const glow = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 2.1);
    glow.addColorStop(0, rgba(gold, (isLightMode ? 0.14 : 0.24) * alphaScale));
    glow.addColorStop(0.5, rgba(peach, (isLightMode ? 0.06 : 0.1) * alphaScale));
    glow.addColorStop(1, rgba(peach, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Rotating wireframe solar rings
    const rot = time * 0.14 - pointerX * 0.25;
    ctx.lineWidth = Math.max(0.9, dpr * 0.7);
    for (let r = 0; r < 6; r++) {
      const angle = (r / 6) * Math.PI + rot;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * (0.3 + 0.12 * Math.sin(time * 0.5 + r)), 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(gold, (isLightMode ? 0.18 : 0.28) * alphaScale);
      ctx.stroke();
      ctx.restore();
    }

    // Fine radial solar light lines (line-art rays)
    const rayCount = 24;
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2 + time * 0.04;
      const inner = radius * 1.06;
      const outer = radius * (1.35 + (i % 3 === 0 ? 0.42 : 0.16) + Math.sin(time * 1.2 + i) * 0.06);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.strokeStyle = rgba(i % 2 === 0 ? gold : peach, (isLightMode ? 0.2 : 0.34) * alphaScale);
      ctx.stroke();
    }

    // Dotted solar corona
    for (const d of sunCoronaDots) {
      const a = d.angle + time * d.speed;
      const dist = radius * d.radiusMul;
      const x = cx + Math.cos(a) * dist;
      const y = cy + Math.sin(a) * dist;
      ctx.fillStyle = rgba(gold, d.alpha * (isLightMode ? 0.5 : 0.85) * alphaScale);
      const sz = d.size * dpr;
      ctx.fillRect(x - sz * 0.5, y - sz * 0.5, sz, sz);
    }
  }

  function render(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const time = now * 0.001;

    // Smooth scroll & pointer interpolation (canvural-style easing)
    const prevScroll = scrollSmooth;
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-dt * 4.5);
    scrollSmooth += (scrollTarget - scrollSmooth) * ease;
    scrollVel = Math.abs(scrollSmooth - prevScroll) / Math.max(0.008, dt);

    pointerX += (targetPointerX - pointerX) * (1 - Math.exp(-dt * 4));
    pointerY += (targetPointerY - pointerY) * (1 - Math.exp(-dt * 4));

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, mainCanvas.width, mainCanvas.height);

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.globalCompositeOperation = isLightMode ? "source-over" : "lighter";
    ctx.lineCap = "round";

    // Color stops along journey: Earth Cyan -> Milky Way Indigo/Violet -> Sun Gold
    const earthCol = isLightMode ? [29, 78, 216] : [56, 189, 248];
    const midCol = isLightMode ? [99, 102, 241] : [139, 92, 246];
    const sunCol = isLightMode ? [217, 119, 6] : [255, 188, 104];

    // 1. Background sky star dots (with subtle scroll warp lines when scrolling fast)
    const warpLen = reducedMotion.matches ? 0 : Math.min(18, scrollVel * 18);
    const starColor = isLightMode ? [71, 85, 105] : [232, 236, 255];

    for (const s of skyStars) {
      const px = s.x * width + pointerX * 12 * (s.size - 0.8);
      const py = ((s.y * height - scrollSmooth * height * 0.25) % height + height) % height;
      const twinkle = 0.75 + 0.25 * Math.sin(time * s.speed + s.phase);
      const a = s.alpha * twinkle * (isLightMode ? 0.35 : 0.72);

      if (warpLen > 2.5) {
        ctx.strokeStyle = rgba(starColor, a * 0.8);
        ctx.lineWidth = Math.max(0.8, s.size * 0.7);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + warpLen);
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(starColor, a);
        ctx.fillRect(px, py, s.size, s.size);
      }
    }

    // 2. Milky Way curved guide lines (minimalist fine orbital trajectories from Earth to Sun)
    ctx.lineWidth = Math.max(0.85, 0.9);
    for (let strand = -1; strand <= 1; strand++) {
      ctx.beginPath();
      const steps = 48;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const sp = milkyWaySpine(t, scrollSmooth);
        const wave = Math.sin(t * Math.PI * 3 + time * 0.25 + strand) * (16 + Math.sin(t * Math.PI) * 34);
        const x = sp.x + strand * (22 + Math.sin(t * Math.PI) * 44) + wave + pointerX * 18;
        const y = sp.y + pointerY * 12;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, rgba(earthCol, isLightMode ? 0.14 : 0.22));
      grad.addColorStop(0.5, rgba(midCol, isLightMode ? 0.12 : 0.2));
      grad.addColorStop(1, rgba(sunCol, isLightMode ? 0.16 : 0.26));
      ctx.strokeStyle = grad;
      ctx.stroke();
    }

    // 3. Milky Way dot river & constellation line segments between key nodes
    const visibleNodes = [];
    for (const d of milkyWayDots) {
      const sp = milkyWaySpine(d.t, scrollSmooth);
      const bob = Math.sin(time * 0.45 + d.drift) * 4;
      const x = sp.x + d.spread * width + pointerX * (10 + d.z * 14);
      const y = sp.y + bob + pointerY * (8 + d.z * 10);

      if (y < -40 || y > height + 40) continue;

      const c = d.t < 0.5
        ? mixRgb(earthCol, midCol, d.t * 2)
        : mixRgb(midCol, sunCol, (d.t - 0.5) * 2);

      ctx.fillStyle = rgba(c, d.alpha * (isLightMode ? 0.42 : 0.8));
      ctx.fillRect(x - d.size * 0.5, y - d.size * 0.5, d.size, d.size);

      if (d.isNode) {
        visibleNodes.push({ x, y, c });
      }
    }

    // Connect nearby Milky Way nodes with ultra-thin constellation lines
    ctx.lineWidth = 0.75;
    const maxDist = width < 640 ? 110 : 155;
    for (let i = 0; i < visibleNodes.length; i++) {
      const a = visibleNodes[i];
      for (let j = i + 1; j < Math.min(visibleNodes.length, i + 5); j++) {
        const b = visibleNodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist < maxDist) {
          const lineAlpha = (1 - dist / maxDist) * (isLightMode ? 0.16 : 0.26);
          ctx.strokeStyle = rgba(a.c, lineAlpha);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // 4. Draw Earth at the start of the Milky Way (t = 0)
    const earthPos = milkyWaySpine(0, scrollSmooth);
    const earthRadius = Math.min(118, Math.max(66, width * 0.085));
    drawEarth(
      earthPos.x + pointerX * 22,
      earthPos.y + pointerY * 14,
      earthRadius,
      time,
      1
    );

    // 5. Draw Sun at the destination of the Milky Way (t = 1)
    const sunPos = milkyWaySpine(1, scrollSmooth);
    const sunRadius = Math.min(110, Math.max(62, width * 0.08));
    drawSun(
      sunPos.x + pointerX * 20,
      sunPos.y + pointerY * 14,
      sunRadius,
      time,
      1
    );

    ctx.restore();

    // Copy to low-res bloom canvas in dark mode for crisp neon glow
    bCtx.clearRect(0, 0, bloomCanvas.width, bloomCanvas.height);
    if (!isLightMode) {
      bCtx.drawImage(mainCanvas, 0, 0, bloomCanvas.width, bloomCanvas.height);
    }
  }

  function loop(now) {
    if (!document.hidden && !reducedMotion.matches) {
      render(now);
    }
    rafId = requestAnimationFrame(loop);
  }

  // Event listeners
  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("scroll", updateScrollTarget, { passive: true });
  window.addEventListener(
    "pointermove",
    (e) => {
      targetPointerX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      targetPointerY = (e.clientY / Math.max(1, height) - 0.5) * 2;
    },
    { passive: true }
  );

  // Observe theme changes on <html>
  const themeObserver = new MutationObserver(() => {
    checkTheme();
    if (reducedMotion.matches) render(performance.now());
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });

  checkTheme();
  resize();
  render(performance.now());
  if (!reducedMotion.matches) {
    rafId = requestAnimationFrame(loop);
  }
})();
