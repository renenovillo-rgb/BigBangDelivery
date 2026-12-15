import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Layers, Pencil, Plus, RefreshCw } from 'lucide-react';
import { adminService } from '../../services/admin.service';
import type { Categoria } from '../../types';
import {
  Button,
  Card,
  EmptyState,
  FeedbackBanner,
  Field,
  LoadingState,
  Modal,
  PageHeading,
  Pill,
  Switch,
} from './components/ui';
import { avisoCatalogo, extractErrorMessage, inputCls } from './components/utils';

export const CategoriesPage = () => {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [editing, setEditing] = useState<Categoria | 'new' | null>(null);
  const [nombre, setNombre] = useState<string>('');
  const [descripcion, setDescripcion] = useState<string>('');
  const [icono, setIcono] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

  const reloadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminService.getCategorias();
      setCategorias(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudieron cargar las categorías.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const data = await adminService.getCategorias();
        if (!cancelled) setCategorias(data);
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudieron cargar las categorías.'),
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const openModal = (category: Categoria | 'new') => {
    setEditing(category);
    setNombre(category === 'new' ? '' : category.nombre);
    setDescripcion(category === 'new' ? '' : category.descripcion ?? '');
    setIcono(category === 'new' ? '' : category.icono ?? '');
    setFormError('');
  };

  const closeModal = () => {
    setEditing(null);
    setFormError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = nombre.trim();
    if (cleanName.length < 3) {
      setFormError('El nombre debe tener al menos 3 caracteres.');
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        nombre: cleanName,
        descripcion: descripcion.trim() || undefined,
        icono: icono.trim() || undefined,
      };

      if (editing === 'new') {
        const created = await adminService.crearCategoria(payload);
        setCategorias((prev) => [...prev, created]);
        setFeedback({ type: 'success', message: `Categoría “${created.nombre}” creada.` });
      } else if (editing) {
        const updated = await adminService.updateCategoria(editing.id, payload);
        setCategorias((prev) => prev.map((item) => (item.id === editing.id ? updated : item)));
        setFeedback({ type: 'success', message: `Categoría “${updated.nombre}” actualizada.` });
      }
      closeModal();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'No se pudo guardar la categoría.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (category: Categoria) => {
    const nextState = !category.activa;
    setTogglingId(category.id);
    setFeedback(null);
    try {
      const { productosPublicados, ...updated } = await adminService.updateCategoria(
        category.id,
        { activa: nextState },
      );
      setCategorias((prev) => prev.map((item) => (item.id === category.id ? updated : item)));
      const aviso = avisoCatalogo(productosPublicados, nextState);
      setFeedback({
        type: 'success',
        message: nextState
          ? `Categoría “${category.nombre}” activada.${aviso}`
          : `Categoría “${category.nombre}” desactivada.${aviso}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo cambiar el estado de la categoría.'),
      });
    } finally {
      setTogglingId(null);
    }
  };

  if (loading) {
    return <LoadingState label="Cargando categorías del catálogo…" />;
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Categorías"
        subtitle="Define y organiza las categorías del marketplace comunitario. Las desactivadas dejan de aparecer para nuevas publicaciones."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void reloadCategories()}>
              <RefreshCw className="h-4 w-4" /> Actualizar
            </Button>
            <Button onClick={() => openModal('new')}>
              <Plus className="h-5 w-5" /> Nueva categoría
            </Button>
          </div>
        }
      />

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {categorias.length > 0 ? (
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
          {categorias.map((category) => (
            <Card
              key={category.id}
              className={`flex flex-col p-5 transition ${category.activa ? '' : 'opacity-70'}`}
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#D9E7D6] text-[#4A6B4E]">
                  {category.icono ? (
                    <span className="text-lg leading-none" aria-hidden="true">
                      {category.icono}
                    </span>
                  ) : (
                    <Layers className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-extrabold text-[#2F3A2F]">
                    {category.nombre}
                  </p>
                  <p className="text-xs text-[#2F3A2F]/55">
                    {category.activa ? 'Visible en el catálogo' : 'Oculta para nuevas publicaciones'}
                  </p>
                </div>
                <Switch
                  checked={category.activa}
                  disabled={togglingId === category.id}
                  onChange={() => void handleToggle(category)}
                  label={`${category.activa ? 'Desactivar' : 'Activar'} ${category.nombre}`}
                />
              </div>

              <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm leading-relaxed text-[#2F3A2F]/65">
                {category.descripcion || 'Sin descripción registrada.'}
              </p>

              <div className="mt-4 flex items-center gap-2 border-t border-[#2F3A2F]/10 pt-3">
                <Pill tone={category.activa ? 'green' : 'gray'}>
                  {category.activa ? 'Activa' : 'Inactiva'}
                </Pill>
                <span className="flex-1" />
                <Button variant="secondary" size="sm" onClick={() => openModal(category)}>
                  <Pencil className="h-4 w-4" /> Editar
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Layers}
          title="Aún no hay categorías registradas"
          text="Crea la primera categoría para habilitar la organización del catálogo."
          action={
            <Button onClick={() => openModal('new')}>
              <Plus className="h-5 w-5" /> Nueva categoría
            </Button>
          }
        />
      )}

      {editing && (
        <Modal
          onClose={closeModal}
          title={editing === 'new' ? 'Nueva categoría' : 'Editar categoría'}
          subtitle="Los cambios se reflejarán de inmediato en el catálogo."
          footer={
            <>
              <Button variant="secondary" disabled={saving} onClick={closeModal}>
                Cancelar
              </Button>
              <Button type="submit" form="category-form" disabled={saving}>
                {editing === 'new' ? 'Crear categoría' : 'Guardar cambios'}
              </Button>
            </>
          }
        >
          <form id="category-form" noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4 pb-3">
            <Field label="Nombre" error={formError || undefined}>
              <input
                value={nombre}
                onChange={(e) => {
                  setNombre(e.target.value);
                  setFormError('');
                }}
                placeholder="Ej: Productos Agrícolas"
                className={inputCls}
              />
            </Field>
            <Field label="Descripción (opcional)">
              <textarea
                rows={3}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="¿Qué productos o servicios agrupa esta categoría?"
                className={`${inputCls} resize-none`}
              />
            </Field>
            <Field
              label="Ícono (opcional)"
              hint="Puedes ingresar un emoji o identificador corto (ej: 🌿, 🍯)."
            >
              <input
                value={icono}
                onChange={(e) => setIcono(e.target.value)}
                placeholder="Ej: 🌿"
                className={inputCls}
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default CategoriesPage;
