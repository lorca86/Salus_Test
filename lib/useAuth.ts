"use client";

import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { observarSesion, obtenerPerfil } from "@/lib/auth";
import type { UserProfile } from "@/lib/types";

interface EstadoAuth {
  usuario: User | null;
  perfil: UserProfile | null;
  cargando: boolean;
}

export function useAuth(): EstadoAuth {
  const [estado, setEstado] = useState<EstadoAuth>({
    usuario: null,
    perfil: null,
    cargando: true,
  });

  useEffect(() => {
    let activo = true;
    const unsubscribe = observarSesion(async (user) => {
      if (!activo) return;
      if (!user) {
        setEstado({ usuario: null, perfil: null, cargando: false });
        return;
      }
      try {
        const perfil = await obtenerPerfil(user.uid);
        if (activo) {
          setEstado({ usuario: user, perfil, cargando: false });
        }
      } catch (err) {
        console.error("Error al cargar perfil del evaluador:", err);
        if (activo) {
          setEstado({ usuario: user, perfil: null, cargando: false });
        }
      }
    });
    return () => {
      activo = false;
      unsubscribe();
    };
  }, []);

  return estado;
}
