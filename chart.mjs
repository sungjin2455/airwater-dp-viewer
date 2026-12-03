import { formatFlow, formatMeasurement } from "./data.mjs";

const plotFont = '"Pretendard", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

export function createChart(canvas, tooltip, tooltipFields) {
  const frame = canvas.parentElement;
  const context = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let groups = [];
  let limits = null;
  let markers = [];

  function resize() {
    const size = frame.getBoundingClientRect();
    if (!context || !size.width || !size.height) return;
    const pixelRatio = window.devicePixelRatio || 1;
    width = size.width;
    height = size.height;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    draw();
  }

  function draw() {
    tooltip.hidden = true;
    markers = [];
    if (!context || !limits || !width || !height) return;

    const ctx = context;
    const xAxis = makeAxis(0, limits.xMax, width < 480 ? 4 : 7);
    const yAxis = makeAxis(limits.yMin, limits.yMax, height < 340 ? 5 : 7);
    ctx.clearRect(0, 0, width, height);
    ctx.font = "12px " + plotFont;

    const labelWidth = Math.max(...yAxis.ticks.map(tick => ctx.measureText(formatMeasurement(tick)).width));
    const left = Math.min(Math.max(54, labelWidth + 36), width * 0.28);
    const right = width - 14;
    const top = 13;
    const bottom = height - 53;
    const toX = value => left + scale(value, xAxis) * (right - left);
    const toY = value => bottom - scale(value, yAxis) * (bottom - top);

    drawGrid(ctx, xAxis.ticks, yAxis.ticks, { left, right, top, bottom, toX, toY });
    drawAxisTitles(ctx, { left, right, top, bottom });

    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 5, top - 5, right - left + 10, bottom - top + 10);
    ctx.clip();

    for (const group of groups) {
      const positions = group.points.map(point => ({
        x: toX(point.fraction * 100),
        y: toY(point.pressure),
        point,
      }));

      ctx.strokeStyle = group.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let index = 0; index < positions.length; index++) {
        const { x, y } = positions[index];
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const radius = positions.length > 120 ? 2.5 : 4.3;
      for (const position of positions) {
        drawMarker(ctx, position.x, position.y, radius, group.color, group.marker);
        markers.push(position);
      }
    }
    ctx.restore();
  }

  function showTooltip(event) {
    const bounds = canvas.getBoundingClientRect();
    const pointerX = event.clientX - bounds.left;
    const pointerY = event.clientY - bounds.top;
    let nearest = null;
    let nearestDistance = event.pointerType === "touch" ? 26 ** 2 : 15 ** 2;

    for (const marker of markers) {
      const distance = (pointerX - marker.x) ** 2 + (pointerY - marker.y) ** 2;
      if (distance < nearestDistance) {
        nearest = marker;
        nearestDistance = distance;
      }
    }

    tooltip.hidden = nearest === null;
    if (!nearest) return;

    tooltipFields.flow.textContent = "물 유량 " + formatFlow(nearest.point.flow) + " kg/min";
    tooltipFields.fraction.textContent = "공기 질량분율 " + formatMeasurement(nearest.point.fraction * 100) + "%";
    tooltipFields.pressure.textContent = "압력강하 " + formatMeasurement(nearest.point.pressure) + " mbar";

    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;
    const preferredX = nearest.x + 12 + tooltipWidth < width ? nearest.x + 12 : nearest.x - 12 - tooltipWidth;
    tooltip.style.left = Math.max(4, Math.min(width - tooltipWidth - 4, preferredX)) + "px";
    tooltip.style.top = Math.max(4, Math.min(height - tooltipHeight - 4, nearest.y - tooltipHeight - 9)) + "px";
  }

  canvas.addEventListener("pointermove", event => {
    if (event.pointerType !== "touch") showTooltip(event);
  });
  canvas.addEventListener("pointerdown", showTooltip);
  canvas.addEventListener("pointerleave", event => {
    if (event.pointerType !== "touch") tooltip.hidden = true;
  });
  new ResizeObserver(resize).observe(frame);
  resize();

  return {
    update(visibleGroups, axisLimits) {
      groups = visibleGroups;
      limits = axisLimits;
      draw();
    },
  };
}

function makeAxis(min, max, targetTicks) {
  const rawStep = (max - min) / targetTicks;
  const unit = 10 ** Math.floor(Math.log10(rawStep));
  const multiplier = [1, 2, 2.5, 5, 10].find(value => value >= rawStep / unit);
  const step = unit * multiplier;

  if (!Number.isFinite(step) || step <= 0) {
    return { min, max, ticks: min < 0 && max > 0 ? [min, 0, max] : [min, max] };
  }

  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  const start = first * step;
  const end = last * step;
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { min, max, ticks: min < 0 && max > 0 ? [min, 0, max] : [min, max] };
  }

  return {
    min: start,
    max: end,
    ticks: Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step),
  };
}

function scale(value, { min, max }) {
  const denominator = max - min;
  if (Number.isFinite(denominator)) return (value - min) / denominator;
  return (value / 2 - min / 2) / (max / 2 - min / 2);
}

function drawGrid(ctx, xTicks, yTicks, { left, right, top, bottom, toX, toY }) {
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#e0e8ed";
  ctx.fillStyle = "#4b616f";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (const tick of yTicks) {
    const y = toY(tick);
    line(ctx, left, y, right, y);
    ctx.fillText(formatMeasurement(tick), left - 8, y);
  }

  ctx.strokeStyle = "#edf2f5";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const tick of xTicks) {
    const x = toX(tick);
    line(ctx, x, top, x, bottom);
    ctx.fillText(formatMeasurement(tick), x, bottom + 10);
  }

  ctx.strokeStyle = "#8ca2af";
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, bottom);
  ctx.lineTo(right, bottom);
  ctx.stroke();
}

function drawAxisTitles(ctx, { left, right, top, bottom }) {
  ctx.fillStyle = "#243e4d";
  ctx.font = "600 13px " + plotFont;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("공기 질량분율 x (%)", (left + right) / 2, bottom + 39);
  ctx.save();
  ctx.translate(11, (top + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("압력강하 ΔP (mbar)", 0, 0);
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawMarker(ctx, x, y, radius, color, marker) {
  ctx.beginPath();
  if (marker === 0) {
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
  } else if (marker === 1) {
    ctx.rect(x - radius, y - radius, 2 * radius, 2 * radius);
  } else if (marker === 2) {
    ctx.moveTo(x, y - radius - 1);
    ctx.lineTo(x + radius + 1, y);
    ctx.lineTo(x, y + radius + 1);
    ctx.lineTo(x - radius - 1, y);
    ctx.closePath();
  } else {
    ctx.moveTo(x, y - radius - 1);
    ctx.lineTo(x + radius + 1, y + radius);
    ctx.lineTo(x - radius - 1, y + radius);
    ctx.closePath();
  }

  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.15;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
}
