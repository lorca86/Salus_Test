"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/useAuth";
import { crearPaciente, listarPacientes, eliminarPaciente } from "@/lib/patients";
import { calcularEdadAnios } from "@/lib/dates";
import type { Patient, Sexo } from "@/lib/types";
import { Plus, X, Trash2 } from "lucide-react";

export default function PacientesPage() {
  const { usuario } = useAuth();
  const [pacientes, setPacientes] = useState<Patient[]>([]);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [nombreCompleto, setNombreCompleto] = useState("");
  const [fechaNacimiento, setFechaNacimiento] = useState("");
  const [sexo, setSexo] = useState<Sexo>("femenino");
  const [notas, setNotas] = useState("");

  useEffect(() => {
    if (!usuario) return;
    void cargar(usuario.uid);
  }, [usuario]);

  async function cargar(evaluadorId: string) {
    setError(null);
    try {
      setPacientes(await listarPacientes(evaluadorId));
    } catch (err) {
      console.error("Error al cargar pacientes:", err);
      setError("No se pudo cargar la lista de pacientes.");
    }
  }

  async function eliminar(p: Patient) {
    if (!usuario) return;
    if (
      !window.confirm(
        `¿Eliminar el expediente de ${p.nombreCompleto}? Se borrarán también todas sus evaluaciones y resultados. Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    setEliminandoId(p.id);
    setError(null);
    try {
      await eliminarPaciente(p.id, usuario.uid);
      setPacientes((prev) => prev.filter((x) => x.id !== p.id));
    } catch (err) {
      console.error("Error al eliminar paciente:", err);
      setError("No se pudo eliminar el expediente. Intente de nuevo.");
    } finally {
      setEliminandoId(null);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!usuario) return;
    setGuardando(true);
    setError(null);
    try {
      await crearPaciente({
        evaluadorId: usuario.uid,
        nombreCompleto,
        fechaNacimiento,
        edad: calcularEdadAnios(fechaNacimiento),
        sexo,
        notas,
      });
      setNombreCompleto("");
      setFechaNacimiento("");
      setNotas("");
      setMostrarForm(false);
      await cargar(usuario.uid);
    } catch (err) {
      console.error("Error al guardar paciente:", err);
      setError("No se pudo guardar el paciente. Intente de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-clinical-slate-800">Pacientes</h1>
        <Button onClick={() => setMostrarForm((v) => !v)}>
          {mostrarForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {mostrarForm ? "Cancelar" : "Nuevo paciente"}
        </Button>
      </div>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {mostrarForm && (
        <Card className="mb-6">
          <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Nombre completo</label>
              <input
                required
                value={nombreCompleto}
                onChange={(e) => setNombreCompleto(e.target.value)}
                className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Fecha de nacimiento</label>
              <input
                type="date"
                required
                value={fechaNacimiento}
                onChange={(e) => setFechaNacimiento(e.target.value)}
                className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Sexo / Género</label>
              <select
                value={sexo}
                onChange={(e) => setSexo(e.target.value as Sexo)}
                className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
              >
                <option value="femenino">Femenino</option>
                <option value="masculino">Masculino</option>
                <option value="otro">Otro</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-clinical-slate-700">Notas</label>
              <textarea
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                className="w-full rounded-lg border border-clinical-slate-200 px-3 py-2 text-sm"
                rows={3}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={guardando}>
                {guardando ? "Guardando…" : "Guardar paciente"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="space-y-2">
        {pacientes.map((p) => {
          const edadMostrada = p.fechaNacimiento ? calcularEdadAnios(p.fechaNacimiento) : p.edad;
          return (
            <Card key={p.id} className="flex items-center justify-between gap-3 hover:border-clinical-blue-300">
              <a
                href={`/pacientes/detalle/?id=${p.id}`}
                className="flex flex-1 items-center justify-between gap-3"
              >
                <div>
                  <p className="font-medium text-clinical-slate-800">{p.nombreCompleto}</p>
                  <p className="text-sm text-clinical-slate-500">
                    {edadMostrada} años · {p.sexo}
                  </p>
                </div>
                <span className="text-sm text-clinical-blue-600">Ver expediente →</span>
              </a>
              <button
                type="button"
                onClick={() => void eliminar(p)}
                disabled={eliminandoId === p.id}
                title="Eliminar paciente"
                className="rounded-md p-1.5 text-clinical-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </Card>
          );
        })}
        {pacientes.length === 0 && !error && (
          <p className="text-clinical-slate-400">Aún no hay pacientes registrados.</p>
        )}
      </div>
    </div>
  );
}
