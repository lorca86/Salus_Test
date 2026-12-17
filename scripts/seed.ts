/**
 * Seed del catálogo de pruebas (`tests`) y baremos de ejemplo
 * (`normative_tables`) en Firestore.
 *
 * PHQ-9 y GAD-7 se cargan completos (son instrumentos de dominio público,
 * de uso clínico y educativo libre). El resto del catálogo (VARK, ZAVIC,
 * Cleaver, Proceso Pensante, Valores Personales, BDI-II, M-CHAT-R, 16PF,
 * ABC y ADOS-2) se crea con su ESTRUCTURA completa (tipo, algoritmo,
 * dominios, si requiere baremo, si es de observación) pero con un set de
 * preguntas de ejemplo/placeholder: son instrumentos con derechos de autor
 * o que requieren capacitación clínica para su reactivo oficial, así que
 * el equipo debe cargar el ítem oficial licenciado antes de usarlos en
 * producción.
 *
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json npm run seed
 */

import { initializeApp, cert, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import type { TestDefinition, NormativeTable } from "../lib/types";

import { CATALOGO, BAREMOS_EJEMPLO } from "../lib/seedData";

const app = initializeApp({
  credential: process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? applicationDefault()
    : cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? "{}")),
});
const db = getFirestore(app);


async function main() {
  const batch = db.batch();

  for (const test of CATALOGO) {
    batch.set(db.collection("tests").doc(test.id), test);
  }
  for (const tabla of BAREMOS_EJEMPLO) {
    batch.set(db.collection("normative_tables").doc(tabla.id), tabla);
  }

  await batch.commit();
  console.log(`Catálogo cargado: ${CATALOGO.length} tests, ${BAREMOS_EJEMPLO.length} tablas de baremo.`);
}

main().catch((err) => {
  console.error("Error al ejecutar el seed:", err);
  process.exit(1);
});
