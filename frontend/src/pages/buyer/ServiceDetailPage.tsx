import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Loader2,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { usePublicSeller } from '../../platform/platformContext';
import type { BuyerOutletContext } from './BuyerLayout';
import type { Service } from './catalog';
import { servicioDesdeApi } from './catalogoAdapter';
import { catalogoApi } from './services/catalogoApi';
import { UUID_REGEX, money, ratingLabel } from './buyerFormat';
import {
  BuyerContainer,
  MediaPager,
  PrimaryButton,
  SellerProfile,
} from './buyerUi';
import { ServiceRequestModal } from './ServiceRequestModal';

const SERVICE_STEPS = [
  'Envías tu solicitud con el día y los detalles.',
  'El prestador la revisa y te contacta para confirmar horario y precio final.',
  'Recibes el servicio y sigues tu solicitud en "Mis compras".',
];

const ServiceDetailContent = ({ service }: { service: Service }) => {
  // ?solicitar=1: el comprador vuelve del login y retoma su solicitud.
  const [searchParams, setSearchParams] = useSearchParams();
  const closed = service.storeOpen === false;
  const [requesting, setRequesting] = useState(() => !closed && searchParams.get('solicitar') === '1');

  useEffect(() => {
    if (searchParams.has('solicitar')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const demoSeller = usePublicSeller(service.sellerId);
  const seller = service.seller ?? demoSeller;
  const Icon = service.icon;

  return (
    <>
      <div className="grid gap-6 pt-4 lg:grid-cols-2 lg:gap-12 lg:pt-6">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <MediaPager
            legend={seller.legend}
            backLabel="Volver al servicio"
            main={
              <div
                className={`relative flex h-full items-center justify-center bg-gradient-to-br pb-12 ${service.tone}`}
              >
                {service.image ? (
                  <img
                    src={service.image}
                    alt={service.title}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <Icon
                    className={`h-44 w-44 sm:h-60 sm:w-60 lg:h-72 lg:w-72 ${service.iconColor}`}
                    strokeWidth={0.9}
                  />
                )}
                <span className="absolute left-4 top-4 flex items-center gap-1.5 rounded-full bg-[#4F6F52] px-3 py-1.5 text-[11px] font-semibold text-[#F7F3E8] shadow sm:text-xs">
                  <BadgeCheck className="h-3.5 w-3.5" /> Aprobado por la administración
                </span>
              </div>
            }
            profile={
              <SellerProfile
                seller={seller}
                tone={service.tone}
                iconColor={service.iconColor}
                Icon={Icon}
                countLabel="Trabajos"
              />
            }
          />
        </div>

        <div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold leading-tight text-[#2F3A2F] sm:text-4xl">
                {service.title}
              </h1>
              <p className="mt-1 text-sm font-semibold text-[#4F6F52]">{service.provider}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#2F3A2F]/60 sm:text-sm">
                <span className="flex items-center gap-1">
                  <Star className="h-4 w-4 fill-[#D9A441] text-[#D9A441]" />{' '}
                  {ratingLabel(service.rating)}
                  {service.jobs > 0 && <> · {service.jobs} trabajos</>}
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="h-4 w-4 text-[#86A789]" /> {service.zone}
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-2xl font-extrabold text-[#4F6F52] sm:text-3xl">
                {money(service.price)}
              </div>
              <div className="text-[11px] text-[#2F3A2F]/50 sm:text-xs">por {service.unit}</div>
            </div>
          </div>

          <div className="mt-5 rounded-3xl bg-[#FFFFFF] p-4 ring-1 ring-black/5 sm:p-5">
            <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#2F3A2F]">
              <ShieldCheck className="h-4 w-4 text-[#4F6F52]" /> Sobre este servicio
            </div>
            <p className="text-[13px] leading-relaxed text-[#2F3A2F]/70 sm:text-sm">
              {service.description}
            </p>
            <p className="mt-3 text-xs text-[#2F3A2F]/55">
              La tarifa es referencial: el precio final se confirma con el prestador según tu
              necesidad.
            </p>
          </div>

          <h2 className="mb-2.5 mt-6 text-sm font-bold text-[#2F3A2F]">Cómo funciona</h2>
          <ol className="space-y-2.5">
            {SERVICE_STEPS.map((t, i) => (
              <li
                key={t}
                className="flex items-start gap-3 rounded-2xl bg-[#FFFFFF] p-3.5 text-sm text-[#2F3A2F]/80 ring-1 ring-black/5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4F6F52] text-xs font-bold text-[#F7F3E8]">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>

          <PrimaryButton className="mt-6" disabled={closed} onClick={() => setRequesting(true)}>
            {closed ? (
              'Prestador cerrado por ahora'
            ) : (
              <>
                Solicitar servicio <ArrowRight className="h-5 w-5" />
              </>
            )}
          </PrimaryButton>
          {closed && (
            <p className="mt-3 rounded-2xl bg-[#F8EBC2]/70 px-4 py-3 text-sm text-[#6B5410]">
              {service.provider} cerró su tienda por ahora y no está recibiendo solicitudes. Vuelve a
              intentarlo más tarde.
            </p>
          )}
        </div>
      </div>

      {requesting && (
        <ServiceRequestModal service={service} onClose={() => setRequesting(false)} />
      )}
    </>
  );
};

export const ServiceDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const catalogo = useOutletContext<BuyerOutletContext>();
  const [fetched, setFetched] = useState<{ id: string; service: Service | null } | null>(null);

  const fromCatalog = id ? catalogo.services.find((s) => s.id === id) ?? null : null;
  const shouldFetchApi = Boolean(
    id && !fromCatalog && catalogo.origen !== 'cargando' && UUID_REGEX.test(id),
  );

  useEffect(() => {
    if (!shouldFetchApi || !id) return;
    let cancelled = false;
    catalogoApi
      .getProducto(id)
      .then((item) => {
        if (cancelled) return;
        setFetched({
          id,
          service: item.tipo === 'SERVICIO' ? servicioDesdeApi(item) : null,
        });
      })
      .catch(() => {
        if (!cancelled) setFetched({ id, service: null });
      });
    return () => {
      cancelled = true;
    };
  }, [id, shouldFetchApi]);

  const service = fromCatalog ?? (fetched !== null && fetched.id === id ? fetched.service : null);
  const loading =
    catalogo.origen === 'cargando' || (shouldFetchApi && fetched?.id !== id);

  return (
    <BuyerContainer className="pt-5 sm:pt-7">
      <Link
        to="/catalogo?tipo=servicios"
        className="inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#2F3A2F] shadow-sm ring-1 ring-black/5 transition hover:bg-[#DCE8D2]/50"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver a servicios
      </Link>

      {loading ? (
        <div
          role="status"
          className="mt-6 flex items-center justify-center gap-2 rounded-3xl bg-[#FFFFFF] p-12 text-sm text-[#2F3A2F]/60"
        >
          <Loader2 className="h-5 w-5 animate-spin" /> Cargando servicio…
        </div>
      ) : service ? (
        <ServiceDetailContent key={service.id} service={service} />
      ) : (
        <div className="mt-6 rounded-3xl bg-[#FFFFFF] p-10 text-center ring-1 ring-black/5">
          <p className="text-lg font-extrabold text-[#2F3A2F]">Servicio no encontrado</p>
          <p className="mt-1 text-sm text-[#2F3A2F]/60">
            Este servicio ya no se encuentra disponible en el catálogo.
          </p>
          <Link
            to="/catalogo?tipo=servicios"
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[#4F6F52] px-5 py-3 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
          >
            Ver todos los servicios
          </Link>
        </div>
      )}
    </BuyerContainer>
  );
};

export default ServiceDetailPage;
