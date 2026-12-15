"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { RiskBadge } from "@/components/ui/RiskBadge";
import { obtenerPaciente, eliminarPaciente } from "@/lib/patients";
import { listarResultadosPorPaciente } from "@/lib/results";
import { eliminarAsignacion } from "@/lib/assessments";
import { useAuth } from "@/lib/useAuth";
import { calcularEdadAnios } from "@/lib/dates";
import type { Assessment, Patient, Result } from "@/lib/types";
import { Trash2 } from "lucide-react";

function DetallePacienteContenido() {
  const { usuario } = useAuth();
  const params = useSearchParams();
  const id = params.get("id") ?? "";

  const [paciente, setPaciente] = useState<Patient | null>(null);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [resultados, setResultados] = useState<Result[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [eliminandoPaciente, setEliminandoPaciente] = useState(false);

  useEffect(() => {
    if (!id) {
      setError("No se especificó un expediente de paciente.");
      setCargando(false);
      return;
    }
    if (!usuario) return;
    void cargar(usuario.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, usuario]);

  async function cargar(evaluadorId: string) {
    setCargando(true);
    setError(null);
    try {
      const p = await obtenerPaciente(id);
      if (!p) {
        setError("No se encontró el expediente solicitado.");
        return;
      }
      const [resultadosPaciente, snap] = await Promise.all([
        listarResultadosPorPaciente(id),
        getDocs(
          query(
            collection(db, "assessments"),
            where("evaluadorId", "==", evaluadorId),
            where("patientId", "==", id)
          )
        ),
      ]);
      setPaciente(p);
      setResultados(resultadosPaciente);
      setAssessments(
        snap.docs
          .map((d) => d.data() as Assessment)
          .sort((a, b) => (b.creadoEn ?? "").localeCompare(a.creadoEn ?? ""))
      );
    } catch (err) {
      console.error("Error al cargar expediente:", err);
      setError("No se pudo cargar el expediente del paciente.");
    } finally {
      setCargando(false);
    }
  }

  async function eliminar(assessmentId: string) {
    if (!window.confirm("¿Eliminar esta evaluación y su resultado? Esta acción no se puede deshacer.")) {
      return;
    }
    setEliminandoId(assessmentId);
    try {
      await eliminarAsignacion(assessmentId);
      setAssessments((prev) => prev.filter((a) => a.id !== assessmentId));
      setResultados((prev) => prev.filter((r) => r.assessmentId !== assessmentId));
    } catch (err) {
      console.error("Error al eliminar evaluación:", err);
      setError("No se pudo eliminar la evaluación.");
    } finally {
      setEliminandoId(null);
    }
  }

  async function eliminarPacienteActual() {
    if (!paciente || !usuario) return;
    if (
      !window.confirm(
        `¿Eliminar el expediente de ${paciente.nombreCompleto}? Se borrarán también todas sus evaluaciones y resultados. Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    setEliminandoPaciente(true);
    try {
      await eliminarPaciente(paciente.id, usuario.uid);
      window.location.href = "/pacientes/";
    } catch (err) {
      console.error("Error al eliminar paciente:", err);
      setEliminandoPaciente(false);
      setError("No se pudo eliminar el expediente del paciente.");
    }
  }

  if (cargando) return <p className="text-clinical-slate-400">Cargando expediente…</p>;
  if (error || !paciente) return <p className="text-red-600">{error ?? "No se encontró el expediente."}</p>;

  const edadMostrada = paciente.fechaNacimiento
    ? calcularEdadAnios(paciente.fechaNacimiento)
    : paciente.edad;

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-clinical-slate-800">{paciente.nombreCompleto}</h1>
          <p className="text-sm text-clinical-slate-500">
            {edadMostrada} años · {paciente.sexo} · Nacimiento: {paciente.fechaNacimiento}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => (window.location.href = `/pruebas/?patientId=${paciente.id}`)}
          >
            Aplicar prueba ahora
          </Button>
          <Button onClick={() => (window.location.href = `/asignaciones/?patientId=${paciente.id}`)}>
            Asignar a distancia
          </Button>
          <button
            type="button"
            onClick={() => void eliminarPacienteActual()}
            disabled={eliminandoPaciente}
            title="Eliminar paciente"
            className="rounded-lg border border-red-200 p-2 text-red-500 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {paciente.notas && (
        <Card className="mb-6">
          <p className="mb-1 text-sm font-medium text-clinical-slate-700">Notas clínicas</p>
          <p className="text-sm text-clinical-slate-600">{paciente.notas}</p>
        </Card>
      )}

      <h2 className="mb-3 text-lg font-semibold text-clinical-slate-800">Evaluaciones</h2>
      <div className="space-y-2">
        {assessments.map((a) => {
          const resultado = resultados.find((r) => r.assessmentId === a.id);
          return (
            <Card key={a.id} className="flex items-center justify-between">
              <div>
                <p className="font-medium text-clinical-slate-800">{a.testId}</p>
                <p className="text-sm text-clinical-slate-500">
                  {a.modalidad} · {a.estado}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {resultado && <RiskBadge nivel={resultado.nivelRiesgo} />}
                {a.estado === "completado" && (
                  <a
                    href={`/asignaciones/reporte/?id=${a.id}`}
                    className="text-sm font-medium text-clinical-blue-600"
                  >
                    Ver reporte →
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void eliminar(a.id)}
                  disabled={eliminandoId === a.id}
                  title="Eliminar evaluación"
                  className="rounded-md p-1.5 text-clinical-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          );
        })}
        {assessments.length === 0 && (
          <p className="text-clinical-slate-400">Este paciente aún no tiene evaluaciones.</p>
        )}
      </div>
    </div>
  );
}

export default function DetallePacientePage() {
  return (
    <Suspense fallback={null}>
      <DetallePacienteContenido />
    </Suspense>
  );
}
