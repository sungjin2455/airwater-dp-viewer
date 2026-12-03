const expectedColumns = [
  { name: "water_kg_min", label: "물 유량" },
  { name: "air_mass_fraction", label: "공기 질량분율" },
  { name: "pressure_drop_mbar", label: "압력강하" },
];
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

const seriesColors = [
  "#087b71", "#2f5fba", "#b85b29", "#864aa2", "#9d3e58", "#4f6c26", "#385863",
];

export const exampleCsv = [
  "water_kg_min,air_mass_fraction,pressure_drop_mbar",
  "0.6,0,0.8",
  "0.6,0.006,3.3",
  "0.6,0.013,6.1",
  "0.6,0.022,11.8",
  "0.6,0.031,15.7",
  "0.6,0.043,20.5",
  "0.6,0.056,27.1",
  "0.6,0.072,36.3",
  "1.0,0,1.7",
  "1.0,0.006,5.1",
  "1.0,0.013,10.8",
  "1.0,0.022,16.8",
  "1.0,0.031,24.7",
  "1.0,0.043,33.2",
  "1.0,0.056,44.3",
  "1.0,0.072,54.7",
  "1.4,0,3.4",
  "1.4,0.006,8.2",
  "1.4,0.013,15.6",
  "1.4,0.022,25.3",
  "1.4,0.031,35.8",
  "1.4,0.043,47.6",
  "1.4,0.056,60.8",
  "1.4,0.072,74.2",
].join("\r\n") + "\r\n";

export function parseExperimentCsv(csv) {
  const [header, ...rows] = readCsv(csv.replace(/^\uFEFF/, ""));
  if (!header || rows.length === 0) {
    throw new Error("CSV에 열 이름과 데이터 행을 한 줄 이상 넣어 주세요.");
  }

  const columnNames = header.cells.map(value => value.toLowerCase());
  const airDensityIndex = columnNames.indexOf("air_density_kg_m3");
  const indices = expectedColumns.map(({ name }) => {
    const index = columnNames.indexOf(name);
    if (index === -1) {
      throw new Error("CSV에서 " + name + " 열을 찾을 수 없습니다. ‘CSV 형식’을 확인해 주세요.");
    }
    if (index !== columnNames.lastIndexOf(name)) {
      throw new Error("CSV의 " + name + " 열 이름이 중복되어 있습니다.");
    }
    return index;
  });

  return rows.map(({ cells, line }) => {
    if (cells.length !== columnNames.length) {
      throw new Error("CSV " + line + "행의 열 개수가 첫 줄과 다릅니다.");
    }

    const [flow, fraction, pressure] = indices.map((index, field) => {
      const value = cells[index];
      if (!decimal.test(value) || !Number.isFinite(Number(value))) {
        throw new Error("CSV " + line + "행의 " + expectedColumns[field].label + "에 숫자를 입력해 주세요.");
      }
      return Number(value);
    });

    if (flow < 0) {
      throw new Error("CSV " + line + "행의 물 유량은 0 kg/min 이상이어야 합니다.");
    }
    if (fraction < 0 || fraction > 1) {
      throw new Error("CSV " + line + "행의 공기 질량분율은 0~1 사이로 입력해 주세요. 예를 들어 5%는 0.05입니다.");
    }
    const point = { flow, fraction, pressure };
    const airDensity = cells[airDensityIndex];
    if (airDensity) {
      point.airDensity = decimal.test(airDensity) ? Number(airDensity) : NaN;
    }
    return point;
  });
}

function readCsv(text) {
  const records = [];
  let cells = [];
  let value = "";
  let line = 1;
  let rowLine = 1;
  let quoted = false;
  let quoteClosed = false;

  function finishCell() {
    cells.push(value.trim());
    value = "";
    quoteClosed = false;
  }

  function finishRecord() {
    finishCell();
    if (cells.length > 1 || cells[0] !== "") {
      records.push({ cells, line: rowLine });
    }
    cells = [];
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    const next = text[index + 1];
    if (quoted) {
      if (character === '"' && next === '"') {
        value += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        value += character;
        if (character === "\n" || (character === "\r" && next !== "\n")) line++;
      }
    } else if (character === ",") {
      finishCell();
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && next === "\n") index++;
      finishRecord();
      line++;
      rowLine = line;
    } else if (quoteClosed) {
      if (character !== " " && character !== "\t") throw invalidQuotes(line);
    } else if (character === '"') {
      if (value.trim() !== "") throw invalidQuotes(line);
      value = "";
      quoted = true;
    } else {
      value += character;
    }
  }

  if (quoted) throw invalidQuotes(rowLine);
  finishRecord();
  return records;
}

function invalidQuotes(line) {
  return new Error("CSV " + line + "행의 따옴표를 확인해 주세요.");
}

export function groupByWaterFlow(points) {
  const grouped = new Map();
  for (const point of points) {
    if (!grouped.has(point.flow)) grouped.set(point.flow, []);
    grouped.get(point.flow).push(point);
  }

  return [...grouped.entries()]
    .sort(([a], [b]) => a - b)
    .map(([flow, groupPoints], index) => ({
      flow,
      points: groupPoints.sort((a, b) => a.fraction - b.fraction),
      color: seriesColors[index % seriesColors.length],
      marker: index % 4,
    }));
}

export function axisLimits(points, getX = point => point.fraction * 100) {
  let xMax = 0;
  let yMin = 0;
  let yMax = 0;
  for (const point of points) {
    xMax = Math.max(xMax, getX(point));
    yMin = Math.min(yMin, point.pressure);
    yMax = Math.max(yMax, point.pressure);
  }
  return { xMax: xMax || 1, yMin, yMax: yMin === yMax ? 1 : yMax };
}

export function superficialVelocities(point, { area, airDensity, waterDensity }) {
  const waterMassFlow = point.flow / 60;
  const water = finiteVelocity(waterMassFlow / waterDensity / area);
  const density = point.airDensity ?? airDensity;
  let air = null;

  if (point.fraction === 0) {
    air = 0;
  } else if (point.fraction < 1 && point.flow > 0 && Number.isFinite(density) && density > 0) {
    const airMassFlow = waterMassFlow * point.fraction / (1 - point.fraction);
    air = finiteVelocity(airMassFlow / density / area);
  }

  const total = air === null || water === null ? null : finiteVelocity(air + water);
  return { air, water, total };
}

function finiteVelocity(value) {
  return Number.isFinite(value) ? value : null;
}

export function formatFlow(value) {
  return Number.isInteger(value) && Math.abs(value) < 1e12 ? value.toFixed(1) : String(value);
}

const valueFormat = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 9,
  useGrouping: false,
});

export function formatMeasurement(value) {
  const magnitude = Math.abs(value);
  if (magnitude >= 1e7 || (magnitude > 0 && magnitude < 1e-4)) {
    return value.toExponential(2);
  }
  return valueFormat.format(value);
}
