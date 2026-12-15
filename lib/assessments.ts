import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { generarTokenAcceso, generarPinAcceso } from "@/lib/tokens";
import { calcularResultado } from "@/lib/scoring/engine";
import { calcularADOS2 } from "@/lib/scoring/custom/ados2";
import { calcularEdadAnios, calcularEdadMeses } from "@/lib/dates";
import type {
  Assessment,
  ModalidadAplicacion,
  NormativeTable,
  Patient,
  Result,
  TestDefinition,
} from "@/lib/types";

function edadActualPaciente(paciente: Pick<Patient, "edad"> & { fechaNacimiento?: string }): number {
  if (paciente.fechaNacimiento) {
    return calcularEdadAnios(paciente.fechaNacimiento);
  }
  return paciente.edad;
}

export async function crearAsignacion(params: {
  testId: string;
  patientId: string;
  evaluadorId: string;
  modalidad: ModalidadAplicacion;
  paciente: Pick<Patient, "edad" | "sexo"> & { fechaNacimiento?: string };
}): Promise<Assessment> {
  const token = generarTokenAcceso();
  // El token es también el ID del documento: así el enlace remoto (o la
  // tablet) solo necesita conocer este identificador impredecible para
  // leer/actualizar ÚNICAMENTE este assessment (ver firestore.rules).
  const ref = doc(db, "assessments", token);
  const nuevo: Assessment = {
    id: token,
    testId: params.testId,
    patientId: params.patientId,
    evaluadorId: params.evaluadorId,
    tokenAcceso: token,
    modalidad: params.modalidad,
    estado: "pendiente",
    respuestas: {},
    pacienteEdad: edadActualPaciente(params.paciente),
    pacienteSexo: params.paciente.sexo,
    creadoEn: new Date().toISOString(),
    // El PIN es una fricción de UI adicional al enlace (se entrega por un
    // canal aparte, p. ej. por teléfono), no una credencial independiente:
    // quien ya tiene el enlace puede leer el documento y, con él, el PIN.
    ...(params.modalidad === "remoto" ? { pinAcceso: generarPinAcceso() } : {}),
  };
  await setDoc(ref, nuevo);
  return nuevo;
}

export async function obtenerAsignacion(id: string): Promise<Assessment | null> {
  const snap = await getDoc(doc(db, "assessments", id));
  return snap.exists() ? (snap.data() as Assessment) : null;
}

// Guardado incremental: se llama en cada respuesta para no perder progreso
// si la tablet pierde conexión (Firestore encola la escritura offline).
export async function guardarRespuesta(
  assessmentId: string,
  preguntaId: string,
  valor: number | string,
  estadoActual: Assessment["estado"]
): Promise<void> {
  const ref = doc(db, "assessments", assessmentId);
  await updateDoc(ref, {
    [`respuestas.${preguntaId}`]: valor,
    estado: estadoActual === "pendiente" ? "en_proceso" : estadoActual,
    ...(estadoActual === "pendiente" ? { iniciadoEn: new Date().toISOString() } : {}),
  });
}

export async function finalizarAsignacion(
  assessment: Assessment,
  test: TestDefinition
): Promise<void> {
  let tablas: NormativeTable[] = [];
  if (test.requiereBaremo) {
    const tablasSnap = await getDocs(
      query(collection(db, "normative_tables"), where("testId", "==", test.id))
    );
    tablas = tablasSnap.docs.map((d) => d.data() as NormativeTable);
  }

  const paciente = { edad: assessment.pacienteEdad, sexo: assessment.pacienteSexo };
  const resultado = calcularResultado(assessment, test, paciente, tablas);

  // Usar assessment.id como ID del resultado garantiza idempotencia y evita
  // resultados duplicados si el envío se reintenta.
  await setDoc(doc(db, "results", assessment.id), resultado);
  await updateDoc(doc(db, "assessments", assessment.id), {
    estado: "completado",
    completadoEn: new Date().toISOString(),
  });
}

// Aplicación en vivo: el evaluador corre la prueba dentro de su propio panel
// (no un enlace remoto ni la tablet) y guarda assessment + resultado en un
// solo paso, ya con todas las respuestas contestadas.
export async function crearYFinalizarAplicacionDirecta(params: {
  testId: string;
  patientId: string;
  evaluadorId: string;
  respuestas: Record<string, number | string>;
  paciente: Pick<Patient, "edad" | "sexo"> & { fechaNacimiento?: string };
  test: TestDefinition;
}): Promise<{ assessment: Assessment; resultado: Result }> {
  const token = generarTokenAcceso();
  const ahora = new Date().toISOString();
  const edadActual = edadActualPaciente(params.paciente);
  const assessment: Assessment = {
    id: token,
    testId: params.testId,
    patientId: params.patientId,
    evaluadorId: params.evaluadorId,
    tokenAcceso: token,
    modalidad: "presencial",
    estado: "completado",
    respuestas: params.respuestas,
    pacienteEdad: edadActual,
    pacienteSexo: params.paciente.sexo,
    iniciadoEn: ahora,
    completadoEn: ahora,
    creadoEn: ahora,
  };
  await setDoc(doc(db, "assessments", token), assessment);

  let tablas: NormativeTable[] = [];
  if (params.test.requiereBaremo) {
    const tablasSnap = await getDocs(
      query(collection(db, "normative_tables"), where("testId", "==", params.testId))
    );
    tablas = tablasSnap.docs.map((d) => d.data() as NormativeTable);
  }
  const resultadoData = calcularResultado(
    assessment,
    params.test,
    { edad: edadActual, sexo: params.paciente.sexo },
    tablas
  );
  await setDoc(doc(db, "results", token), resultadoData);

  return { assessment, resultado: { id: token, ...resultadoData } };
}

// Finaliza una observación con algoritmo personalizado (p.ej. ADOS-2), cuyo
// cálculo no es una suma genérica por dominio sino un algoritmo propio por
// módulo que además puede depender de la edad exacta en MESES del paciente
// (no solo el año, como en el resto del catálogo) — de ahí que reciba el
// Patient completo en vez de los campos denormalizados del assessment.
export async function finalizarObservacionPersonalizada(
  assessment: Assessment,
  test: TestDefinition,
  paciente: Pick<Patient, "fechaNacimiento">
): Promise<Result> {
  const meses = calcularEdadMeses(paciente.fechaNacimiento, new Date());
  const { puntuacionesDirectas, clasificaciones, nivelRiesgo } = calcularADOS2(
    test.codigo,
    assessment.respuestas,
    meses
  );

  const entradas = Object.entries(puntuacionesDirectas)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
  const resumenTexto = `${test.nombre} - ${entradas}. ${Object.values(clasificaciones).join(" · ")}`;

  const resultadoData: Omit<Result, "id"> = {
    assessmentId: assessment.id,
    patientId: assessment.patientId,
    evaluadorId: assessment.evaluadorId,
    testId: test.id,
    puntuacionesDirectas,
    puntuacionesConvertidas: {},
    percentiles: {},
    clasificaciones,
    nivelRiesgo,
    resumenTexto,
    fechaCalculo: new Date().toISOString(),
  };

  await setDoc(doc(db, "results", assessment.id), resultadoData);
  await updateDoc(doc(db, "assessments", assessment.id), {
    estado: "completado",
    completadoEn: new Date().toISOString(),
  });

  return { id: assessment.id, ...resultadoData };
}

// Borra una evaluación aplicada por error: el resultado asociado (si existe)
// y el assessment mismo. Las reglas de Firestore solo permiten esto al
// evaluador dueño del assessment.
export async function eliminarAsignacion(assessmentId: string): Promise<void> {
  const resultadosSnap = await getDocs(
    query(collection(db, "results"), where("assessmentId", "==", assessmentId))
  );
  await Promise.all(resultadosSnap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, "assessments", assessmentId));
}
