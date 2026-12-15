import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import TmdbSearch from '@/components/add/TmdbSearch';
import MediaForm from '@/components/add/MediaForm';

const emptyForm = {
  title: '', title_alt: '', year: null, rating: 5, category: '', director: '',
  genre1: '', genre2: '', status: 'Visto', comments: '', highlight1: '', highlight2: '',
  highlight3: '', favorite_quote: '', watched_at: '', country: '', synopsis: '',
  poster_url: '', tmdb_id: '', overrated: false, underrated: false
};

// Estados que cuentan como "vista". Al pasar a uno de ellos se guarda la fecha (seen_at).
const WATCHED = ['Visto', 'Visto muchas veces', 'Favorito'];
const nowIso = () => new Date().toISOString();

export default function AddNew() {
  const [data, setData] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [editId, setEditId] = useState(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [markSeen, setMarkSeen] = useState(false);
  const [initialQ] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [orig, setOrig] = useState(null); // { status, seen_at } de la obra que se edita

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('edit');
    const seen = params.get('seen') === '1';
    if (id) {
      setIsEdit(true);
      setEditId(id);
      setMarkSeen(seen);
      // Carga directa por id (antes se listaban solo 1000 obras y las antiguas no se podían editar).
      base44.entities.MediaItem.get(id).then(item => {
        if (!item) return;
        setOrig({ status: item.status, seen_at: item.seen_at || null });
        const cleaned = {};
        Object.keys(emptyForm).forEach(key => {
          cleaned[key] = item[key] ?? emptyForm[key];
        });
        if (item.rating == null) cleaned.rating = null;
        // "Ya la vi": pasa a Visto y deja la nota para que la pongas tú.
        if (seen) { cleaned.status = 'Visto'; cleaned.rating = null; }
        setData(cleaned);
      }).catch(() => toast.error('No se pudo cargar la obra'));
    }
  }, []);

  const handleTmdbSelect = (result) => {
    setData(prev => ({
      ...prev,
      title: result.title || prev.title,
      year: result.year || prev.year,
      director: result.director || prev.director,
      genre1: result.genre1 || prev.genre1,
      genre2: result.genre2 || prev.genre2,
      country: result.country || prev.country,
      synopsis: result.synopsis || prev.synopsis,
      poster_url: result.poster_url || prev.poster_url,
      tmdb_id: result.tmdb_id || prev.tmdb_id,
    }));
  };

  const handleSubmit = async () => {
    if (!data.title.trim()) return;
    setSaving(true);
    const payload = { ...data };
    // Clean empty strings to null
    Object.keys(payload).forEach(k => {
      if (payload[k] === '') payload[k] = undefined;
    });
    // Por defecto "Visto": evita que las obras sin estado caigan en el limbo (no aparecen en ningún listado).
    if (!payload.status) payload.status = 'Visto';
    // Las pendientes no llevan nota.
    if (payload.status === 'Pendiente') payload.rating = null;

    try {
      if (isEdit && editId) {
        // Fecha de visionado: solo cuando pasa de no-vista a vista (y no tenía ya fecha).
        if (orig && WATCHED.includes(payload.status) && !WATCHED.includes(orig.status) && !orig.seen_at) payload.seen_at = nowIso();
        await base44.entities.MediaItem.update(editId, payload);
        toast.success(markSeen ? 'Movida de Pendientes a tu biblioteca' : 'Obra actualizada');
      } else {
        // ¿Ya existe esta película? Si estaba en Pendientes, se actualiza esa en vez de duplicarla.
        let existing = [];
        if (payload.tmdb_id) {
          existing = await base44.entities.MediaItem.filter({ tmdb_id: String(payload.tmdb_id) }, '-created_date', 10);
        }
        const pendingCopy = existing.find(i => i.status === 'Pendiente' || i.status === 'En progreso');
        const watchedCopy = existing.find(i => i !== pendingCopy);
        if (pendingCopy && payload.status === 'Pendiente') {
          toast.info('Ya la tenías en Pendientes');
          setSaving(false);
          return;
        } else if (pendingCopy) {
          if (WATCHED.includes(payload.status)) payload.seen_at = nowIso();
          await base44.entities.MediaItem.update(pendingCopy.id, payload);
          toast.success('Estaba en Pendientes: la he movido a tu biblioteca');
        } else if (watchedCopy && !window.confirm(`"${watchedCopy.title}" ya está en tu biblioteca (${watchedCopy.status}). ¿Añadirla otra vez?`)) {
          setSaving(false);
          return;
        } else {
          if (WATCHED.includes(payload.status)) payload.seen_at = nowIso();
          await base44.entities.MediaItem.create(payload);
          toast.success(payload.status === 'Pendiente' ? 'Añadida a Pendientes' : 'Obra añadida a tu biblioteca');
        }
      }
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey?.[0] === 'string' && q.queryKey[0].startsWith('media-items') });
      if (!isEdit) setData({ ...emptyForm });
      else navigate(markSeen ? '/watchlist' : '/library');
    } catch (e) {
      toast.error('No se pudo guardar: ' + (e?.message || 'error desconocido'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-[900px] mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          {markSeen ? '¡La has visto!' : isEdit ? 'Editar Obra' : 'Añadir Nueva Obra'}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {markSeen ? 'Ponle nota y, si quieres, tu reseña. Saldrá de Pendientes al guardar.' : isEdit ? 'Modifica los datos de esta obra' : 'Busca en TMDB o rellena manualmente'}
        </p>
      </div>

      {/* TMDB Search */}
      {!isEdit && (
        <div className="mb-8 p-5 bg-card rounded-xl border border-border">
          <h2 className="text-sm font-semibold text-foreground mb-3">Búsqueda Automática</h2>
          <TmdbSearch onSelect={handleTmdbSelect} initialQuery={initialQ} />
        </div>
      )}

      {/* Form */}
      <div className="bg-card rounded-xl border border-border p-4 md:p-6">
        <MediaForm
          data={data}
          setData={setData}
          onSubmit={handleSubmit}
          isEdit={isEdit}
          saving={saving}
        />
      </div>
    </div>
  );
}