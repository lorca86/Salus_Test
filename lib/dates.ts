// Utilidades de fecha seguras frente a desfases de zona horaria (UTC vs local).
// Un string "YYYY-MM-DD" pasado directo a `new Date(...)` se interpreta como
// 00:00 UTC, lo que en zonas UTC-6/UTC-7/UTC-8 retrocede un día (y en enero 1
// retrocede un año). Aquí parseamos YYYY-MM-DD en horario local explícitamente.

export function parsearFechaLocal(fechaISO: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaISO.trim());
  if (match) {
    const [, anio, mes, dia] = match;
    return new Date(Number(anio), Number(mes) - 1, Number(dia));
  }
  return new Date(fechaISO);
}

export function calcularEdadAnios(fechaNacimientoISO: string, fechaReferencia = new Date()): number {
  const nacimiento = parsearFechaLocal(fechaNacimientoISO);
  if (Number.isNaN(nacimiento.getTime())) return 0;
  let edad = fechaReferencia.getFullYear() - nacimiento.getFullYear();
  const m = fechaReferencia.getMonth() - nacimiento.getMonth();
  if (m < 0 || (m === 0 && fechaReferencia.getDate() < nacimiento.getDate())) {
    edad--;
  }
  return Math.max(0, edad);
}

export function calcularEdadMeses(fechaNacimientoISO: string, fechaReferencia = new Date()): number {
  const nacimiento = parsearFechaLocal(fechaNacimientoISO);
  if (Number.isNaN(nacimiento.getTime())) return 0;
  let meses =
    (fechaReferencia.getFullYear() - nacimiento.getFullYear()) * 12 +
    (fechaReferencia.getMonth() - nacimiento.getMonth());
  if (fechaReferencia.getDate() < nacimiento.getDate()) {
    meses--;
  }
  return Math.max(0, meses);
}
