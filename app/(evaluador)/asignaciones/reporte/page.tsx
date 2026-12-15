"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { RiskBadge } from "@/components/ui/RiskBadge";
import { obtenerAsignacion } from "@/lib/assessments";
import { obtenerTest } from "@/lib/catalog";
import { obtenerPaciente } from "@/lib/patients";
import { obtenerResultadoPorAssessment } from "@/lib/results";
import type { Assessment, Patient, Result, TestDefinition } from "@/lib/types";
import { FileDown, FileText } from "lucide-react";

function ReporteContenido() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";

  const [datos, setDatos] = useState<{
    assessment: Assessment;
    test: TestDefinition;
    paciente: Patient;
    resultado: Result;
  } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setError("No se especificó el identificador del reporte.");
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
      const assessment = await obtenerAsignacion(id);
      if (!assessment) {
        setError("No se encontró la evaluación solicitada.");
        return;
      }
      const [test, paciente, resultado] = await Promise.all([
        obtenerTest(assessment.testId),
        obtenerPaciente(assessment.patientId),
        obtenerResultadoPorAssessment(id),
      ]);
      if (!test || !paciente || !resultado) {
        setError("El reporte está incompleto o aún no ha sido calculado.");
        return;
      }
      setDatos({ assessment, test, paciente, resultado });
    } catch (err) {
      console.error("Error al cargar reporte:", err);
      setError("No se pudo cargar el reporte clínico.");
    } finally {
      setCargando(false);
    }
  }

  function textoPlano(): string {
    if (!datos) return "";
    const { assessment, test, paciente, resultado } = datos;
    const clasificacionesSueltas = Object.entries(resultado.clasificaciones ?? {}).filter(
      ([k]) => !(k in resultado.puntuacionesDirectas)
    );
    const lineas = [
      "REPORTE CLINICO - SALUS PSICOMETRICO",
      "=====================================",
      `Paciente: ${paciente.nombreCompleto}`,
      `Edad al evaluar: ${assessment.pacienteEdad} | Sexo: ${paciente.sexo} | Fecha de nacimiento: ${paciente.fechaNacimiento}`,
      `Prueba aplicada: ${test.nombre} (${test.codigo})`,
      `Fecha de cálculo: ${new Date(resultado.fechaCalculo).toLocaleString("es-MX")}`,
      "-------------------------------------",
      "Puntuaciones directas:",
      ...Object.entries(resultado.puntuacionesDirectas).map(
        ([k, v]) => `  ${k}: ${v}${resultado.clasificaciones?.[k] ? ` (${resultado.clasificaciones[k]})` : ""}`
      ),
      ...(Object.keys(resultado.percentiles).length
        ? ["Percentiles / escalares:", ...Object.entries(resultado.percentiles).map(([k, v]) => `  ${k}: ${v}`)]
        : []),
      ...(clasificacionesSueltas.length
        ? [
            "Clasificación:",
            ...clasificacionesSueltas.map(([k, v]) => `  ${k.replace(/_/g, " ")}: ${v}`),
          ]
        : []),
      `Nivel de riesgo: ${resultado.nivelRiesgo.toUpperCase()}`,
      "-------------------------------------",
      "Resumen:",
      resultado.resumenTexto,
    ];
    return lineas.join("\n");
  }

  function descargarTexto() {
    const blob = new Blob([textoPlano()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reporte_${datos?.test.codigo}_${datos?.paciente.nombreCompleto.replace(/\s+/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function descargarPDF() {
    if (!datos) return;
    const { jsPDF } = await import("jspdf");
    const pdfDoc = new jsPDF();
    pdfDoc.setFont("courier", "normal");
    pdfDoc.setFontSize(10);

    // Reemplaza guiones largos tipográficos no presentes en WinAnsi/courier estándar
    const contenidoSeguro = textoPlano().replace(/[\u2013\u2014]/g, "-");
    const lineas: string[] = pdfDoc.splitTextToSize(contenidoSeguro, 180);
    const alturaPagina = pdfDoc.internal.pageSize.getHeight();
    const margenSup = 16;
    const margenInf = 16;
    const interlineado = 5.5;
    let y = margenSup;

    for (const linea of lineas) {
      if (y + interlineado > alturaPagina - margenInf) {
        pdfDoc.addPage();
        y = margenSup;
      }
      pdfDoc.text(linea, 14, y);
      y += interlineado;
    }

    pdfDoc.save(`reporte_${datos.test.codigo}_${datos.paciente.nombreCompleto.replace(/\s+/g, "_")}.pdf`);
  }

  if (cargando) return <p className="text-clinical-slate-400">Cargando reporte…</p>;
  if (error || !datos) return <p className="text-red-600">{error ?? "No se encontró el reporte."}</p>;

  const { assessment, test, paciente, resultado } = datos;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-clinical-slate-800">Reporte clínico</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={descargarTexto}>
            <FileText className="h-4 w-4" /> Texto plano
          </Button>
          <Button onClick={() => void descargarPDF()}>
            <FileDown className="h-4 w-4" /> PDF
          </Button>
        </div>
      </div>

      <Card className="mb-4">
        <p className="text-sm text-clinical-slate-500">Paciente</p>
        <p className="font-medium text-clinical-slate-800">{paciente.nombreCompleto}</p>
        <p className="text-sm text-clinical-slate-500">
          {assessment.pacienteEdad} años · {paciente.sexo} · Nacimiento: {paciente.fechaNacimiento}
        </p>
      </Card>

      <Card className="mb-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-medium text-clinical-slate-800">{test.nombre}</p>
          <RiskBadge nivel={resultado.nivelRiesgo} />
        </div>
        <p className="mb-2 text-sm font-medium text-clinical-slate-700">Puntuaciones directas</p>
        <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
          {Object.entries(resultado.puntuacionesDirectas).map(([k, v]) => (
            <div key={k} className="flex flex-col rounded-md bg-clinical-slate-50 px-3 py-1.5">
              <div className="flex justify-between">
                <span className="text-clinical-slate-500">{k}</span>
                <span className="font-medium text-clinical-slate-800">{v}</span>
              </div>
              {resultado.clasificaciones?.[k] && (
                <span className="text-xs text-clinical-blue-600">{resultado.clasificaciones[k]}</span>
              )}
            </div>
          ))}
        </div>
        {Object.keys(resultado.percentiles).length > 0 && (
          <>
            <p className="mb-2 text-sm font-medium text-clinical-slate-700">Percentiles / escalares</p>
            <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
              {Object.entries(resultado.percentiles).map(([k, v]) => (
                <div key={k} className="flex justify-between rounded-md bg-clinical-slate-50 px-3 py-1.5">
                  <span className="text-clinical-slate-500">{k}</span>
                  <span className="font-medium text-clinical-slate-800">{v}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {(() => {
          const clasificacionesSueltas = Object.entries(resultado.clasificaciones ?? {}).filter(
            ([k]) => !(k in resultado.puntuacionesDirectas)
          );
          if (clasificacionesSueltas.length === 0) return null;
          return (
            <div className="mb-3 space-y-1 text-sm">
              {clasificacionesSueltas.map(([k, v]) => (
                <div key={k} className="flex justify-between rounded-md bg-clinical-slate-50 px-3 py-1.5">
                  <span className="text-clinical-slate-500">{k.replace(/_/g, " ")}</span>
                  <span className="font-medium text-clinical-slate-800">{v}</span>
                </div>
              ))}
            </div>
          );
        })()}
        <p className="text-sm text-clinical-slate-600">{resultado.resumenTexto}</p>
      </Card>
    </div>
  );
}

export default function ReportePage() {
  return (
    <Suspense fallback={null}>
      <ReporteContenido />
    </Suspense>
  );
}
