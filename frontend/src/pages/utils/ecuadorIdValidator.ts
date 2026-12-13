export type TipoIdentificacionSri = '04' | '05' | '06' | '07';

export const CONSUMIDOR_FINAL_ID = '9999999999999';
export const CONSUMIDOR_FINAL_MAX_TOTAL = 50.0;

export function isValidEcuadorCedula(cedula: string): boolean {
  if (!/^\d{10}$/.test(cedula)) return false;

  const provincia = Number(cedula.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) return false;

  const tercerDigito = Number(cedula[2]);
  if (tercerDigito >= 6) return false;

  const coef = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let prod = Number(cedula[i]) * coef[i];
    if (prod >= 10) prod -= 9;
    suma += prod;
  }

  const digitoVerificador = (10 - (suma % 10)) % 10;
  return digitoVerificador === Number(cedula[9]);
}

export function isValidEcuadorRuc(ruc: string): boolean {
  if (!/^\d{13}$/.test(ruc)) return false;
  if (ruc === CONSUMIDOR_FINAL_ID) return false;

  const provincia = Number(ruc.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) return false;

  const tercerDigito = Number(ruc[2]);

  // Persona natural: cédula válida + establecimiento >= 001
  if (tercerDigito < 6) {
    const establecimiento = Number(ruc.slice(10, 13));
    return establecimiento >= 1 && isValidEcuadorCedula(ruc.slice(0, 10));
  }

  // Sociedad privada: 3er dígito = 9, Módulo 11 (coeficientes 4,3,2,7,6,5,4,3,2), establecimiento >= 001
  if (tercerDigito === 9) {
    const establecimiento = Number(ruc.slice(10, 13));
    if (establecimiento < 1) return false;
    const coef = [4, 3, 2, 7, 6, 5, 4, 3, 2];
    const suma = coef.reduce((acc, c, i) => acc + Number(ruc[i]) * c, 0);
    const residuo = suma % 11;
    const verificador = residuo === 0 ? 0 : 11 - residuo;
    return verificador === Number(ruc[9]);
  }

  // Entidad pública: 3er dígito = 6, Módulo 11 (coeficientes 3,2,7,6,5,4,3,2), establecimiento >= 0001
  if (tercerDigito === 6) {
    const establecimiento = Number(ruc.slice(9, 13));
    if (establecimiento < 1) return false;
    const coef = [3, 2, 7, 6, 5, 4, 3, 2];
    const suma = coef.reduce((acc, c, i) => acc + Number(ruc[i]) * c, 0);
    const residuo = suma % 11;
    const verificador = residuo === 0 ? 0 : 11 - residuo;
    return verificador === Number(ruc[8]);
  }

  return false;
}

export function validateSriIdentification(
  tipo: TipoIdentificacionSri,
  valor: string,
): string | null {
  const clean = valor.trim();
  if (!clean) return 'Ingresa el número de identificación.';

  switch (tipo) {
    case '05':
      return isValidEcuadorCedula(clean)
        ? null
        : 'Cédula ecuatoriana inválida (debe tener 10 dígitos y dígito verificador válido).';
    case '04':
      return isValidEcuadorRuc(clean)
        ? null
        : 'RUC ecuatoriano inválido (debe tener 13 dígitos válidos y terminar en 001+).';
    case '06':
      return /^[A-Za-z0-9-]{6,20}$/.test(clean)
        ? null
        : 'El pasaporte debe tener entre 6 y 20 caracteres alfanuméricos.';
    case '07':
      return clean === CONSUMIDOR_FINAL_ID
        ? null
        : 'Para Consumidor Final la identificación debe ser 9999999999999.';
  }
}