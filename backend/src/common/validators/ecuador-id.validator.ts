import {
  registerDecorator,
  ValidatorConstraint,
  type ValidationOptions,
  type ValidatorConstraintInterface,
} from 'class-validator';

const COEF_CEDULA = [2, 1, 2, 1, 2, 1, 2, 1, 2] as const;
const COEF_PUBLICA = [3, 2, 7, 6, 5, 4, 3, 2] as const;
const COEF_PRIVADA = [4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

function digitoEn(texto: string, indice: number): number {
  return texto.charCodeAt(indice) - 48;
}

function provinciaValida(dosDigitos: string): boolean {
  const provincia = Number(dosDigitos);
  return (provincia >= 1 && provincia <= 24) || provincia === 30;
}

/** Módulo 11: un resultado de 10 nunca coincide con un dígito, por lo que queda inválido. */
function verificadorModulo11(texto: string, coeficientes: readonly number[]): number {
  let suma = 0;
  for (let i = 0; i < coeficientes.length; i++) {
    suma += digitoEn(texto, i) * coeficientes[i];
  }
  const residuo = suma % 11;
  return residuo === 0 ? 0 : 11 - residuo;
}

export function validarCedulaEcuador(cedula: string): boolean {
  if (typeof cedula !== 'string' || !/^[0-9]{10}$/.test(cedula)) return false;
  if (!provinciaValida(cedula.substring(0, 2))) return false;
  if (digitoEn(cedula, 2) >= 6) return false;

  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let valor = digitoEn(cedula, i) * COEF_CEDULA[i];
    if (valor >= 10) valor -= 9;
    suma += valor;
  }
  const residuo = suma % 10;
  const calculado = residuo === 0 ? 0 : 10 - residuo;
  return calculado === digitoEn(cedula, 9);
}

export function validarRucEcuador(ruc: string): boolean {
  if (typeof ruc !== 'string' || !/^[0-9]{13}$/.test(ruc)) return false;
  if (!provinciaValida(ruc.substring(0, 2))) return false;

  const tercerDigito = digitoEn(ruc, 2);

  // Persona natural (0..5): módulo 10 sobre la cédula + establecimiento (3 dígitos) >= 001
  if (tercerDigito < 6) {
    return validarCedulaEcuador(ruc.substring(0, 10)) && Number(ruc.substring(10, 13)) >= 1;
  }

  // Entidad pública (6): módulo 11, verificador en la posición 9; establecimiento de 4 dígitos >= 0001
  if (tercerDigito === 6) {
    return (
      verificadorModulo11(ruc, COEF_PUBLICA) === digitoEn(ruc, 8) &&
      Number(ruc.substring(9, 13)) >= 1
    );
  }

  // Sociedad privada / fundación / extranjera (9): módulo 11, verificador en la posición 10; establecimiento >= 001
  if (tercerDigito === 9) {
    return (
      verificadorModulo11(ruc, COEF_PRIVADA) === digitoEn(ruc, 9) &&
      Number(ruc.substring(10, 13)) >= 1
    );
  }

  return false;
}

/**
 * Valida el valor EXACTO recibido (sin trim). La normalización (trim) debe hacerse
 * con @Transform en el DTO, para que lo validado sea lo mismo que se persiste.
 */
@ValidatorConstraint({ name: 'isIdentificacionEcuador', async: false })
export class IsIdentificacionEcuadorConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    if (value.length === 10) return validarCedulaEcuador(value);
    if (value.length === 13) return validarRucEcuador(value);
    return false;
  }

  defaultMessage(): string {
    return 'El número de identificación (cédula o RUC) no es válido para Ecuador.';
  }
}

export function IsIdentificacionEcuador(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsIdentificacionEcuadorConstraint,
    });
  };
}