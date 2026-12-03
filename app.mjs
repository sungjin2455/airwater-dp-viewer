import { createChart } from "./chart.mjs?v=2";
import {
  axisLimits,
  exampleCsv,
  formatFlow,
  formatMeasurement,
  groupByWaterFlow,
  parseExperimentCsv,
  superficialVelocities,
} from "./data.mjs?v=2";

const get = id => document.getElementById(id);
const ui = {
  fileInput: get("file-input"),
  fileError: get("file-error"),
  sourceName: get("source-name"),
  sourceDescription: get("source-description"),
  flowOptions: get("flow-options"),
  toggleFlows: get("toggle-flows"),
  chartCount: get("chart-count"),
  chartCanvas: get("chart-canvas"),
  emptyChart: get("empty-chart"),
  velocityAxis: get("velocity-axis"),
  velocityCanvas: get("velocity-canvas"),
  velocityCount: get("velocity-count"),
  velocityError: get("velocity-error"),
  emptyVelocity: get("empty-velocity"),
  velocityLegend: get("velocity-legend"),
  velocityLegendSeries: get("velocity-legend-series"),
  dataTable: get("data-table"),
  tableContent: get("table-content"),
  tableBody: get("table-body"),
  tableNav: get("table-nav"),
  tablePage: get("table-page"),
  tablePrevious: get("table-previous"),
  tableNext: get("table-next"),
  emptyTable: get("empty-table"),
};

const fractionPercent = point => point.fraction * 100;
const chart = createChart(ui.chartCanvas, get("chart-tooltip"), {
  describePoint: point => [
    "물 유량 " + formatFlow(point.flow) + " kg/min",
    "공기 질량분율 " + formatMeasurement(fractionPercent(point)) + "%",
    "압력강하 " + formatMeasurement(point.pressure) + " mbar",
  ],
});

const velocityChart = createChart(ui.velocityCanvas, get("velocity-tooltip"), {
  connectPoints: false,
  describePoint: point => [
    "물 유량 " + formatFlow(point.flow) + " kg/min",
    "공기 겉보기 유속 " + velocityReading(point.velocities.air) + " m/s",
    "물 겉보기 유속 " + velocityReading(point.velocities.water) + " m/s",
    "겉보기 유속 합계 " + velocityReading(point.velocities.total) + " m/s",
    "압력강하 " + formatMeasurement(point.pressure) + " mbar",
  ],
});

const velocityAxisLabels = {
  air: "공기 겉보기 유속",
  water: "물 겉보기 유속",
  total: "공기·물 겉보기 유속 합계",
};
const velocityInputs = [get("pipe-diameter"), get("air-density"), get("water-density")];
const velocityByPoint = new Map();
const pageSize = 12;
const examplePoints = parseExperimentCsv(exampleCsv);
let groups = [];
let selectedFlows = new Set();
let limits = null;
let visiblePoints = [];
let velocitySettingsValid = true;
let page = 0;
let loadRevision = 0;

get("open-file").addEventListener("click", () => ui.fileInput.click());
ui.fileInput.addEventListener("change", async () => {
  const [file] = ui.fileInput.files;
  ui.fileInput.value = "";
  if (!file) return;

  const revision = ++loadRevision;
  showFileError("");
  try {
    const csv = await file.text();
    if (revision !== loadRevision) return;
    showDataset(parseExperimentCsv(csv), file.name, "이 브라우저에서 연 사용자 CSV");
  } catch (error) {
    if (revision !== loadRevision) return;
    showFileError(error instanceof Error ? error.message : "CSV 파일을 읽을 수 없습니다.");
  }
});

get("show-example").addEventListener("click", loadExample);
get("load-example").addEventListener("click", loadExample);
get("download-template").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = "data:text/csv;charset=utf-8," + encodeURIComponent(exampleCsv);
  link.download = "air_water_example.csv";
  document.body.append(link);
  link.click();
  link.remove();
});

ui.flowOptions.addEventListener("change", event => {
  const checkbox = event.target;
  if (!(checkbox instanceof HTMLInputElement) || checkbox.type !== "checkbox") return;

  const flow = Number(checkbox.value);
  if (checkbox.checked) selectedFlows.add(flow);
  else selectedFlows.delete(flow);
  updateResults();
});

ui.toggleFlows.addEventListener("click", () => {
  const selectAll = selectedFlows.size < groups.length;
  selectedFlows = new Set(selectAll ? groups.map(group => group.flow) : []);
  for (const checkbox of ui.flowOptions.querySelectorAll("input")) checkbox.checked = selectAll;
  updateResults();
});

ui.velocityAxis.addEventListener("change", renderVelocityChart);
for (const input of velocityInputs) {
  input.addEventListener("input", () => {
    calculateVelocityData();
    renderVelocityChart();
    if (ui.dataTable.open) renderTable();
  });
}

ui.dataTable.addEventListener("toggle", () => {
  if (ui.dataTable.open) renderTable();
});
ui.tablePrevious.addEventListener("click", () => {
  page--;
  renderTable();
});
ui.tableNext.addEventListener("click", () => {
  page++;
  renderTable();
});

loadExample();

function loadExample() {
  loadRevision++;
  showDataset(examplePoints, "예제 데이터", "기능 시연용 가상 데이터");
}

function showDataset(points, sourceName, sourceDescription) {
  groups = groupByWaterFlow(points);
  selectedFlows = new Set(groups.map(group => group.flow));
  limits = axisLimits(points);
  ui.sourceName.textContent = sourceName;
  ui.sourceDescription.textContent = sourceDescription;
  showFileError("");
  renderFlowOptions();
  calculateVelocityData();
  updateResults();
}

function showFileError(message) {
  ui.fileError.textContent = message;
  ui.fileError.hidden = message === "";
}

function renderFlowOptions() {
  const options = groups.map(group => {
    const label = document.createElement("label");
    label.className = "flow-option";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = String(group.flow);
    checkbox.checked = true;

    const value = document.createElement("span");
    value.className = "flow-value";
    value.textContent = formatFlow(group.flow);

    label.append(checkbox, flowSwatch(group), value);
    return label;
  });
  ui.flowOptions.replaceChildren(...options);
}

function flowSwatch(group) {
  const swatch = document.createElement("span");
  swatch.className = "flow-swatch";
  swatch.style.setProperty("--series-color", group.color);
  swatch.dataset.marker = String(group.marker);
  swatch.setAttribute("aria-hidden", "true");
  return swatch;
}

function updateResults() {
  const visibleGroups = groups.filter(group => selectedFlows.has(group.flow));
  visiblePoints = visibleGroups.flatMap(group => group.points);
  page = 0;

  const count = visibleGroups.length + "개 유량 · " + visiblePoints.length.toLocaleString("ko-KR") + "개 데이터";
  ui.chartCount.textContent = count;
  ui.chartCanvas.setAttribute("aria-label", "공기 질량분율과 압력강하 그래프. " + count);
  ui.toggleFlows.textContent = selectedFlows.size === groups.length ? "전체 해제" : "전체 선택";
  ui.emptyChart.hidden = visiblePoints.length > 0;
  chart.update({
    groups: visibleGroups,
    limits,
    xLabel: "공기 질량분율 x (%)",
    getX: fractionPercent,
  });
  renderVelocityChart();
  if (ui.dataTable.open) renderTable();
}

function calculateVelocityData() {
  const [diameterMm, airDensity, waterDensity] = velocityInputs.map(input => input.valueAsNumber);
  const area = Math.PI * (diameterMm / 2000) ** 2;
  const valid = [
    diameterMm > 0 && Number.isFinite(area) && area > 0,
    Number.isFinite(airDensity) && airDensity > 0,
    Number.isFinite(waterDensity) && waterDensity > 0,
  ];

  velocityInputs.forEach((input, index) => {
    input.setAttribute("aria-invalid", String(!valid[index]));
  });
  velocitySettingsValid = valid.every(Boolean);
  velocityByPoint.clear();
  if (!velocitySettingsValid) return;

  for (const group of groups) {
    for (const point of group.points) {
      const velocities = superficialVelocities(point, { area, airDensity, waterDensity });
      velocityByPoint.set(point, { ...point, velocities });
    }
  }
}

function renderVelocityChart() {
  const mode = ui.velocityAxis.value;
  const xLabel = velocityAxisLabels[mode] + " (m/s)";
  const getX = point => point.velocities[mode];
  const availableGroups = groups.map(group => ({
    ...group,
    points: group.points
      .map(point => velocityByPoint.get(point))
      .filter(point => point && getX(point) !== null),
  }));
  const availablePoints = availableGroups.flatMap(group => group.points);
  const plottedGroups = availableGroups.filter(group => selectedFlows.has(group.flow) && group.points.length > 0);
  const plottedCount = plottedGroups.reduce((count, group) => count + group.points.length, 0);
  const missing = visiblePoints.length - plottedCount;

  ui.velocityCount.textContent = plottedCount.toLocaleString("ko-KR") + "개 유속 데이터";
  ui.velocityLegend.hidden = plottedGroups.length === 0;
  ui.velocityLegendSeries.replaceChildren(...plottedGroups.map(group => {
    const item = document.createElement("li");
    item.append(flowSwatch(group), formatFlow(group.flow));
    return item;
  }));
  ui.velocityCanvas.setAttribute("aria-label", xLabel + "에 따른 압력강하 그래프. " + ui.velocityCount.textContent);
  ui.velocityError.hidden = !velocitySettingsValid || missing === 0;
  if (!ui.velocityError.hidden) {
    ui.velocityError.textContent = "선택한 데이터 중 " + missing + "개는 이 가로축의 유속을 계산할 수 없습니다.";
    if (mode !== "water") {
      ui.velocityError.textContent += " 공기가 흐르는 행의 물 유량과 공기 밀도는 양수, 공기 질량분율은 1 미만인지 확인하세요.";
    }
  }

  ui.emptyVelocity.hidden = plottedCount > 0;
  if (!velocitySettingsValid) {
    ui.emptyVelocity.textContent = "관 내경과 밀도에 양수를 입력해 주세요.";
  } else if (visiblePoints.length === 0) {
    ui.emptyVelocity.textContent = "물 유량을 하나 이상 선택해 주세요.";
  } else {
    ui.emptyVelocity.textContent = "표시할 수 있는 유속 값이 없습니다.";
  }

  velocityChart.update(availablePoints.length === 0 ? null : {
    groups: plottedGroups,
    limits: axisLimits(availablePoints, getX),
    xLabel,
    getX,
  });
}

function velocityReading(value) {
  return value == null ? "—" : formatMeasurement(Number(value.toPrecision(4)));
}

function renderTable() {
  const pageCount = Math.ceil(visiblePoints.length / pageSize);
  ui.emptyTable.hidden = pageCount > 0;
  ui.tableContent.hidden = pageCount === 0;
  if (pageCount === 0) {
    ui.tableBody.replaceChildren();
    return;
  }

  page = Math.max(0, Math.min(page, pageCount - 1));
  const start = page * pageSize;
  const rows = visiblePoints.slice(start, start + pageSize).map(point => {
    const row = document.createElement("tr");
    const velocities = velocityByPoint.get(point)?.velocities;
    const cells = [
      formatFlow(point.flow),
      formatMeasurement(point.fraction * 100),
      formatMeasurement(point.pressure),
      velocityReading(velocities?.air),
      velocityReading(velocities?.water),
    ];
    for (const value of cells) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });

  ui.tableBody.replaceChildren(...rows);
  ui.tableNav.hidden = pageCount === 1;
  ui.tablePrevious.disabled = page === 0;
  ui.tableNext.disabled = page === pageCount - 1;
  ui.tablePage.textContent = (page + 1) + " / " + pageCount;
}
