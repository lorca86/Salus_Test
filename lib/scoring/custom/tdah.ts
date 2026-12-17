import type { NivelRiesgo } from "@/lib/types";

export interface ResultadoTDAH {
  puntuacionesDirectas: Record<string, number>;
  clasificaciones: Record<string, string>;
  nivelRiesgo: NivelRiesgo;
}

function num(respuestas: Record<string, number | string>, id: string): number {
  const v = respuestas[id];
  if (v === undefined || v === null || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isNaN(n) ? 0 : n;
}

// --- 1. SNAP-IV (26 ítems, escala 0-3) ---------------------------------------
// Subescalas: Inatención (1-9, corte >= 1.78 promedio),
// Hiperactividad/Impulsividad (10-18, corte >= 1.44 promedio),
// ODD (19-26, corte >= 1.88 promedio).
export function calcularSNAPIV(
  respuestas: Record<string, number | string>
): ResultadoTDAH {
  let inatencion = 0;
  for (let i = 1; i <= 9; i++) inatencion += num(respuestas, `snap_${i}`);

  let hi = 0;
  for (let i = 10; i <= 18; i++) hi += num(respuestas, `snap_${i}`);

  let odd = 0;
  for (let i = 19; i <= 26; i++) odd += num(respuestas, `snap_${i}`);

  const promInat = inatencion / 9;
  const promHI = hi / 9;
  const promODD = odd / 8;

  const posInat = promInat >= 1.78;
  const posHI = promHI >= 1.44;
  const posODD = promODD >= 1.88;

  let nivelRiesgo: NivelRiesgo = "minimo";
  if (posInat && posHI) nivelRiesgo = "severo";
  else if (posInat || posHI) nivelRiesgo = "moderado";
  else if (posODD) nivelRiesgo = "leve";

  return {
    puntuacionesDirectas: {
      inatencion,
      hiperactividad_impulsividad: hi,
      odd,
    },
    clasificaciones: {
      inatencion: `Prom. ${promInat.toFixed(2)} - ${posInat ? "Positivo (>=1.78): Evaluación clínica de TDAH" : "Negativo (<1.78)"}`,
      hiperactividad_impulsividad: `Prom. ${promHI.toFixed(2)} - ${posHI ? "Positivo (>=1.44): Confirmar con entrevista y observación" : "Negativo (<1.44)"}`,
      odd: `Prom. ${promODD.toFixed(2)} - ${posODD ? "Positivo (>=1.88): Evaluar trastorno oposicionista" : "Negativo (<1.88)"}`,
    },
    nivelRiesgo,
  };
}

// --- 2. ASRS-V1.1 (18 ítems, escala 0-4) ------------------------------------
// Parte A (ítems 1-6): >= 4 marcas en cuadros sombreados => altamente consistente con TDAH.
// Parte B (ítems 7-18): pistas adicionales.
// Umbral de cuadro sombreado por ítem (0=Nunca, 1=Rara vez, 2=Algunas veces,
// 3=Con frecuencia, 4=Muy frecuentemente):
const ASRS_UMBRAL_SOMBREADO: Record<number, number> = {
  1: 2, 2: 2, 3: 2, 4: 3, 5: 3, 6: 3,
  7: 3, 8: 3, 9: 2, 10: 3, 11: 3, 12: 2,
  13: 3, 14: 3, 15: 3, 16: 2, 17: 3, 18: 2,
};

export function calcularASRS(
  respuestas: Record<string, number | string>
): ResultadoTDAH {
  let parteA = 0;
  let parteB = 0;
  let sumaTotal = 0;

  for (let i = 1; i <= 18; i++) {
    const val = num(respuestas, `asrs_${i}`);
    sumaTotal += val;
    if (val >= ASRS_UMBRAL_SOMBREADO[i]) {
      if (i <= 6) parteA++;
      else parteB++;
    }
  }

  const consistente = parteA >= 4;
  let nivelRiesgo: NivelRiesgo = "minimo";
  if (parteA >= 5 && parteB >= 6) nivelRiesgo = "severo";
  else if (consistente) nivelRiesgo = "moderado";
  else if (parteA >= 2) nivelRiesgo = "leve";

  return {
    puntuacionesDirectas: {
      parte_a_sombreados: parteA,
      parte_b_sombreados: parteB,
      total_sombreados: parteA + parteB,
      suma_total: sumaTotal,
    },
    clasificaciones: {
      parte_a_sombreados: consistente
        ? "Positivo (>=4 en Parte A): Síntomas altamente consistentes con TDAH en adultos"
        : "Negativo (<4 en Parte A)",
      parte_b_sombreados: `${parteB} de 12 ítems en rango sombreado (pistas adicionales)`,
    },
    nivelRiesgo,
  };
}

// --- 3. DIVA-5 (Criterios DSM-5 adulto + infancia) --------------------------
export function calcularDIVA5(
  respuestas: Record<string, number | string>
): ResultadoTDAH {
  let inatAdulto = 0;
  let inatInfancia = 0;
  let hiAdulto = 0;
  let hiInfancia = 0;

  for (let i = 1; i <= 9; i++) {
    inatAdulto += num(respuestas, `diva_a${i}_adulto`) ? 1 : 0;
    inatInfancia += num(respuestas, `diva_a${i}_infancia`) ? 1 : 0;
    hiAdulto += num(respuestas, `diva_hi${i}_adulto`) ? 1 : 0;
    hiInfancia += num(respuestas, `diva_hi${i}_infancia`) ? 1 : 0;
  }

  const criterioB = num(respuestas, "diva_criterio_b") ? 1 : 0;
  const disfAdulto = num(respuestas, "diva_disfuncion_adulto") ? 1 : 0;
  const disfInfancia = num(respuestas, "diva_disfuncion_infancia") ? 1 : 0;

  const cumpleInatAdulto = inatAdulto >= 5;
  const cumpleHIAdulto = hiAdulto >= 5;
  const cumpleAdulto = cumpleInatAdulto || cumpleHIAdulto;
  const cumpleInfanciaInicio = criterioB === 1 || inatInfancia >= 3 || hiInfancia >= 3;

  let presentacion: string;
  if (cumpleInatAdulto && cumpleHIAdulto) {
    presentacion = "Presentación combinada (314.01 / F90.2)";
  } else if (cumpleInatAdulto) {
    presentacion = "Presentación predominante con falta de atención (314.00 / F90.0)";
  } else if (cumpleHIAdulto) {
    presentacion = "Presentación predominante hiperactiva/impulsiva (314.01 / F90.1)";
  } else {
    presentacion = "No cumple umbral sintomático adulto (>=5 criterios)";
  }

  let nivelRiesgo: NivelRiesgo = "minimo";
  if (cumpleAdulto && cumpleInfanciaInicio && disfAdulto === 1) {
    nivelRiesgo = "severo";
  } else if (cumpleAdulto) {
    nivelRiesgo = "moderado";
  } else if (inatAdulto >= 3 || hiAdulto >= 3) {
    nivelRiesgo = "leve";
  }

  return {
    puntuacionesDirectas: {
      inatencion_adulto: inatAdulto,
      hiperactividad_adulto: hiAdulto,
      inatencion_infancia: inatInfancia,
      hiperactividad_infancia: hiInfancia,
      criterio_b_inicio: criterioB,
      disfuncion_adulto: disfAdulto,
      disfuncion_infancia: disfInfancia,
    },
    clasificaciones: {
      presentacion_dsm5: presentacion,
      criterio_b_inicio: cumpleInfanciaInicio
        ? "Cumple inicio en la infancia (<12 años)"
        : "Sin evidencia suficiente de inicio antes de los 12 años",
      disfuncion:
        disfAdulto === 1 && disfInfancia === 1
          ? "Disfunción en >=2 áreas en infancia y adultez"
          : disfAdulto === 1
            ? "Disfunción en >=2 áreas en edad adulta"
            : "Sin disfunción significativa reportada en >=2 áreas",
    },
    nivelRiesgo,
  };
}

export function esCodigoTDAH(codigo: string): boolean {
  return codigo === "SNAP_IV" || codigo === "ASRS_V1_1" || codigo === "DIVA_5";
}

export function calcularTDAH(
  codigoTest: string,
  respuestas: Record<string, number | string>
): ResultadoTDAH {
  switch (codigoTest) {
    case "SNAP_IV":
      return calcularSNAPIV(respuestas);
    case "ASRS_V1_1":
      return calcularASRS(respuestas);
    case "DIVA_5":
      return calcularDIVA5(respuestas);
    default:
      throw new Error(`No hay algoritmo TDAH registrado para "${codigoTest}"`);
  }
}
