"use client";

import { useMemo, useRef, useState } from "react";
import { QuestionRenderer } from "@/components/kiosk/QuestionRenderer";
import { Button } from "@/components/ui/Button";
import { guardarRespuesta, finalizarAsignacion } from "@/lib/assessments";
import { bloquearKiosco } from "@/lib/kiosk";
import type { Assessment, TestDefinition } from "@/lib/types";

interface TestRunnerProps {
  assessment: Assessment;
  test: TestDefinition;
  onCompletado: () => void;
}

/**
 * Aplica un test paso a paso dentro del Modo Kiosco (o en modo remoto).
 * Cada respuesta se escribe de inmediato en Firestore (persistencia
 * offline-first vía lib/firebase.ts) sin bloquear la navegación si la tablet
 * pierde conexión temporalmente. Al terminar la última pregunta, calcula el
 * resultado y bloquea la tablet con PIN.
 */
export function TestRunner({ assessment, test, onCompletado }: TestRunnerProps) {
  const pasoInicial = useMemo(() => {
    const prev = assessment.respuestas ?? {};
    const primerSinResponder = test.preguntas.findIndex((p) => prev[p.id] === undefined);
    return primerSinResponder === -1 ? 0 : primerSinResponder;
  }, [assessment.respuestas, test.preguntas]);

  const [pasoActual, setPasoActual] = useState(pasoInicial);
  const [estadoActual, setEstadoActual] = useState<Assessment["estado"]>(assessment.estado);
  const [respuestas, setRespuestas] = useState<Record<string, number | string>>(
    assessment.respuestas ?? {}
  );
  const [pendientesSync, setPendientesSync] = useState(0);
  const [finalizando, setFinalizando] = useState(false);
  const [errorFinalizar, setErrorFinalizar] = useState<string | null>(null);
  const finalizandoRef = useRef(false);

  const pregunta = test.preguntas[pasoActual];
  const progreso = useMemo(
    () =>
      test.preguntas.length > 0
        ? Math.round(((pasoActual + 1) / test.preguntas.length) * 100)
        : 0,
    [pasoActual, test.preguntas.length]
  );

  function responder(valor: number | string) {
    if (finalizandoRef.current || !pregunta) return;
    setErrorFinalizar(null);

    const nuevasRespuestas = { ...respuestas, [pregunta.id]: valor };
    setRespuestas(nuevasRespuestas);

    const estadoPrevio = estadoActual;
    if (estadoPrevio === "pendiente") {
      setEstadoActual("en_proceso");
    }

    // Firestore con persistentLocalCache persiste la escritura localmente al
    // instante; no bloqueamos el avance a la siguiente pregunta esperando ACK
    // de red para que el modo offline de la tablet funcione sin congelarse.
    setPendientesSync((n) => n + 1);
    void guardarRespuesta(assessment.id, pregunta.id, valor, estadoPrevio)
      .catch((err) => {
        console.error("Error al sincronizar respuesta:", err);
      })
      .finally(() => {
        setPendientesSync((n) => Math.max(0, n - 1));
      });

    if (pasoActual + 1 < test.preguntas.length) {
      setPasoActual((p) => Math.min(test.preguntas.length - 1, p + 1));
    } else {
      void finalizar(nuevasRespuestas);
    }
  }

  async function finalizar(respuestasFinales: Record<string, number | string>) {
    if (finalizandoRef.current) return;
    finalizandoRef.current = true;
    setFinalizando(true);
    setErrorFinalizar(null);
    try {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      const promesa = finalizarAsignacion(
        { ...assessment, estado: estadoActual, respuestas: respuestasFinales },
        test
      );
      if (offline) {
        // Sin conexión, Firestore encola `setDoc`/`updateDoc` en IndexedDB y
        // las sincronizará al reconectar, pero la promesa no resuelve hasta
        // recibir ACK del servidor; no dejamos al paciente bloqueado.
        promesa.catch((err) => console.error("Error al sincronizar cierre offline:", err));
        await new Promise((r) => setTimeout(r, 150));
      } else {
        await promesa;
      }
      bloquearKiosco();
      onCompletado();
    } catch (err) {
      console.error("Error al finalizar evaluación:", err);
      finalizandoRef.current = false;
      setFinalizando(false);
      setErrorFinalizar("No se pudo guardar el resultado final. Verifique su conexión e intente nuevamente.");
    }
  }

  if (!pregunta) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-6 text-center">
        <p className="text-lg text-red-600">Esta prueba no contiene preguntas configuradas.</p>
      </div>
    );
  }

  if (finalizando) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <p className="text-xl text-clinical-slate-600">Guardando resultados…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <div className="h-2 w-full bg-clinical-slate-100">
        <div
          className="h-2 bg-clinical-blue-600 transition-all"
          style={{ width: `${progreso}%` }}
        />
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10">
        <span className="mb-6 text-sm font-medium uppercase tracking-wide text-clinical-slate-400">
          {test.nombre} · Pregunta {pasoActual + 1} de {test.preguntas.length}
        </span>
        <QuestionRenderer
          pregunta={pregunta}
          valorSeleccionado={respuestas[pregunta.id]}
          onResponder={responder}
          deshabilitado={finalizando}
        />
        {errorFinalizar && (
          <div className="mt-6 flex flex-col items-center gap-3 text-center">
            <p className="text-sm text-red-600">{errorFinalizar}</p>
            <Button onClick={() => void finalizar(respuestas)}>Reintentar envío</Button>
          </div>
        )}
      </div>

      <div className="flex justify-between px-6 py-4">
        <Button
          variant="ghost"
          disabled={pasoActual === 0 || finalizando}
          onClick={() => setPasoActual((p) => Math.max(0, p - 1))}
        >
          Anterior
        </Button>
        <span className="self-center text-sm text-clinical-slate-400">
          {pendientesSync > 0 ? "Sincronizando…" : "Progreso guardado"}
        </span>
      </div>
    </div>
  );
}
