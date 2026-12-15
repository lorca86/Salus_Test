"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import {
  obtenerAsignacion,
  guardarRespuesta,
  finalizarAsignacion,
  finalizarObservacionPersonalizada,
} from "@/lib/assessments";
import { obtenerTest } from "@/lib/catalog";
import { obtenerPaciente } from "@/lib/patients";
import type { Assessment, Patient, TestDefinition } from "@/lib/types";
import { Eye } from "lucide-react";

function ObservacionContenido() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";

  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [estadoActual, setEstadoActual] = useState<Assessment["estado"]>("pendiente");
  const [test, setTest] = useState<TestDefinition | null>(null);
  const [paciente, setPaciente] = useState<Patient | null>(null);
  const [respuestas, setRespuestas] = useState<Record<string, number | string>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [finalizando, setFinalizando] = useState(false);
  const [completado, setCompletado] = useState(false);

  useEffect(() => {
    if (!id) {
      setError("No se especificó ninguna observación clínica.");
      setCargando(false);
      return;
    }
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function cargar() {
    setCargando(true);
    setError(null);
    try {
      const a = await obtenerAsignacion(id);
      if (!a) {
        setError("No se encontró el registro de observación solicitado.");
        return;
      }
      const [t, p] = await Promise.all([obtenerTest(a.testId), obtenerPaciente(a.patientId)]);
      if (!t || !p) {
        setError("No se pudieron cargar los datos de la prueba o del paciente.");
        return;
      }
      setAssessment(a);
      setEstadoActual(a.estado);
      setTest(t);
      setPaciente(p);
      setRespuestas(a.respuestas ?? {});
      if (a.estado === "completado") {
        setCompletado(true);
      }
    } catch (err) {
      console.error("Error al cargar observación clínica:", err);
      setError("No se pudo cargar la observación clínica.");
    } finally {
      setCargando(false);
    }
  }

  async function calificar(preguntaId: string, valor: number) {
    if (!assessment || completado) return;
    setError(null);
    setRespuestas((prev) => ({ ...prev, [preguntaId]: valor }));
    const estadoPrevio = estadoActual;
    if (estadoPrevio === "pendiente") {
      setEstadoActual("en_proceso");
    }
    try {
      await guardarRespuesta(assessment.id, preguntaId, valor, estadoPrevio);
    } catch (err) {
      console.error("Error al guardar calificación:", err);
      setError("No se pudo sincronizar una calificación. Verifique su conexión.");
    }
  }

  async function finalizar() {
    if (!assessment || !test || !paciente || completado) return;
    setFinalizando(true);
    setError(null);
    try {
      if (test.algoritmoCalculo === "personalizado") {
        await finalizarObservacionPersonalizada(
          { ...assessment, estado: estadoActual, respuestas },
          test,
          paciente
        );
      } else {
        await finalizarAsignacion({ ...assessment, estado: estadoActual, respuestas }, test);
      }
      setEstadoActual("completado");
      setCompletado(true);
    } catch (err) {
      console.error("Error al finalizar observación:", err);
      setError("No se pudo finalizar y calcular el resultado. Intente de nuevo.");
    } finally {
      setFinalizando(false);
    }
  }

  if (cargando) return <p className="text-clinical-slate-400">Cargando…</p>;
  if (!assessment || !test || !paciente) {
    return <p className="text-red-600">{error ?? "No se encontró el registro solicitado."}</p>;
  }

  const dominios = test.dominios ?? ["total"];
  const completo = test.preguntas.every((p) => respuestas[p.id] !== undefined);

  if (completado) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <p className="mb-2 text-lg font-semibold text-clinical-slate-800">Registro guardado</p>
        <p className="mb-4 text-sm text-clinical-slate-500">El resultado ya está disponible en el reporte.</p>
        <Button onClick={() => (window.location.href = `/asignaciones/reporte/?id=${assessment.id}`)}>
          Ver reporte
        </Button>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center gap-3">
        <Eye className="h-6 w-6 text-clinical-blue-600" />
        <div>
          <h1 className="text-2xl font-semibold text-clinical-slate-800">{test.nombre}</h1>
          <p className="text-sm text-clinical-slate-500">
            Registro clínico directo · {paciente.nombreCompleto}
          </p>
        </div>
      </div>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {dominios.map((dominio) => (
        <Card key={dominio} className="mb-4">
          <p className="mb-3 text-sm font-semibold uppercase tracking-wide text-clinical-slate-500">
            {dominio}
          </p>
          <div className="space-y-4">
            {test.preguntas
              .filter((p) => (p.dominio ?? "total") === dominio)
              .map((pregunta) => (
                <div key={pregunta.id}>
                  <p className="mb-2 text-sm text-clinical-slate-700">{pregunta.texto}</p>
                  <div className="flex flex-wrap gap-2">
                    {pregunta.opciones.map((opcion) => (
                      <button
                        key={String(opcion.valor)}
                        type="button"
                        onClick={() => void calificar(pregunta.id, Number(opcion.valor))}
                        className={`rounded-lg border px-3 py-1.5 text-sm ${
                          respuestas[pregunta.id] === opcion.valor
                            ? "border-clinical-blue-600 bg-clinical-blue-50 text-clinical-blue-700"
                            : "border-clinical-slate-200 text-clinical-slate-600"
                        }`}
                      >
                        {opcion.etiqueta}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </Card>
      ))}

      <Button disabled={!completo || finalizando} onClick={() => void finalizar()}>
        {finalizando ? "Calculando…" : "Finalizar y calcular resultado"}
      </Button>
    </div>
  );
}

export default function ObservacionPage() {
  return (
    <Suspense fallback={null}>
      <ObservacionContenido />
    </Suspense>
  );
}
