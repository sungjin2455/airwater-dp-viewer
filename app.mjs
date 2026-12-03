import { createChart } from "./chart.mjs";
import { axisLimits, exampleCsv, formatFlow, formatMeasurement, groupByWaterFlow, parseExperimentCsv } from "./data.mjs";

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
  dataTable: get("data-table"),
  tableContent: get("table-content"),
  tableBody: get("table-body"),
  tableNav: get("table-nav"),
  tablePage: get("table-page"),
  tablePrevious: get("table-previous"),
  tableNext: get("table-next"),
  emptyTable: get("empty-table"),
};

const chart = createChart(ui.chartCanvas, get("chart-tooltip"), {
  flow: get("tooltip-flow"),
  fraction: get("tooltip-fraction"),
  pressure: get("tooltip-pressure"),
});

const pageSize = 12;
const examplePoints = parseExperimentCsv(exampleCsv);
let groups = [];
let selectedFlows = new Set();
let limits = null;
let visiblePoints = [];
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
    label.style.setProperty("--series-color", group.color);

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = String(group.flow);
    checkbox.checked = true;

    const swatch = document.createElement("span");
    swatch.className = "flow-swatch";
    swatch.dataset.marker = String(group.marker);
    swatch.setAttribute("aria-hidden", "true");

    const value = document.createElement("span");
    value.className = "flow-value";
    value.textContent = formatFlow(group.flow);

    label.append(checkbox, swatch, value);
    return label;
  });
  ui.flowOptions.replaceChildren(...options);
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
  chart.update(visibleGroups, limits);
  if (ui.dataTable.open) renderTable();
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
    const cells = [
      formatFlow(point.flow),
      formatMeasurement(point.fraction * 100),
      formatMeasurement(point.pressure),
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
