// Calculamos el rango de fechas que pediremos a KUNNA
function getTimeRange() {
  const ahora = new Date();

  // La fecha objetivo es hoy, o mañana si son las 23:00 o más tarde
  const predictionDate = new Date(ahora);
  
  if (ahora.getHours() >= 23) {
    predictionDate.setDate(predictionDate.getDate() + 1);
  }

  predictionDate.setHours(0, 0, 0, 0);

  // El final del rango es el propio día objetivo sin incluirse
  const end = new Date(predictionDate);

  // El inicio del rango: 3 días antes
  const start = new Date(end);
  start.setDate(start.getDate() - 3);

  return { start, end, predictionDate };
}



// Pide a KUNNA el consumo diario entre dos fechas
async function fetchKunna(timeStart, timeEnd) {
  const headers = {
    "Content-Type": "application/json",
    "x-token-open-api": process.env.TOKEN
  };

  const body = {
    time_range: {
      start: timeStart.toISOString(),
      end: timeEnd.toISOString()
    },
    aggregation: {
      operations: "sum",
      interval_minutes: 1440,
      group_by: "device_id"
    },
    filters: [
      { field: "magnitude", values: ["electricityfacility"] },
      { field: "device_id", values: [process.env.KUNNA_ALIAS] }
    ],
    export_format: "json"
  };

  const response = await fetch(process.env.KUNNA_URL, {
    method: "POST",
    headers: headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new Error(`KUNNA_BAD_STATUS:${response.status}`);
  }

  const json = await response.json();
  return json;
}




// Convierte la respuesta de KUNNA en las tres medidas que necesitamos
function processMeasurements(data) {
  // Extraer los registros de la respuesta
  const records = data?.data?.records;

  if (!Array.isArray(records)) {
    throw new Error("KUNNA_INVALID_RESULT");
  }

  // solo fecha y consumo
  const measurements = records.map(record => ({
    timestamp: new Date(record.timestamp),
    consumption: Number(record.value)
  }));

  // Ordenar más reciente primero
  measurements.sort((a, b) => b.timestamp - a.timestamp);

  // Validar que tenemos tres días
  if (measurements.length < 3) {
    throw new Error("KUNNA_NOT_ENOUGH_DATA");
  }

  return measurements.slice(0, 3);
}




// Construye el vector de 7 features en el orden que espera el modelo
function buildFeatures(measurements, predictionDate) {
  // Los tres consumos, del más reciente al más antiguo
  const consumo_t = measurements[0].consumption;
  const consumo_t_1 = measurements[1].consumption;
  const consumo_t_2 = measurements[2].consumption;

  // Datos de la fecha objetivo, con la numeración de Python
  const hora = predictionDate.getHours();
  const dia_semana = (predictionDate.getDay() + 6) % 7;
  const mes = predictionDate.getMonth() + 1;
  const dia_mes = predictionDate.getDate();

  return [consumo_t, consumo_t_1, consumo_t_2, hora, dia_semana, mes, dia_mes];
}




async function acquireSample() {

    // TODO 1: Obtener los datos desde KUNNA.
    const timeRange = getTimeRange();
    const data = await fetchKunna(timeRange.start, timeRange.end);
    
    // TODO 2: Procesar los datos recibidos.
    const measurements = processMeasurements(data);
   

    // TODO 3: Construir el vector de siete features.
    const features = buildFeatures(measurements, timeRange.predictionDate);
    

    // TODO 4: Devolver el vector.

    return {
        source: "KUNNA",
        deviceId: process.env.KUNNA_ALIAS,
        magnitude: "electricityfacility",
        metric: "kWh",
        timeStart: timeRange.start,
        timeEnd: timeRange.end,
        predictionDate: timeRange.predictionDate,
        measurements: measurements,
        features: features,
        featureCount: features.length
    };
}

module.exports = {
    acquireSample
};