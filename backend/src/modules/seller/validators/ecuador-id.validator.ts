import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';

export function validarCedulaEcuador(cedula: string): boolean {
  if (!/^\d{10}$/.test(cedula)) return false;

  const provincia = parseInt(cedula.substring(0, 2), 10);
  if ((provincia < 1 || provincia > 24) && provincia !== 30) return false;

  const tercerDigito = parseInt(cedula[2], 10);
  if (tercerDigito >= 6) return false;

  const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;

  for (let i = 0; i < 9; i++) {
    let valor = parseInt(cedula[i], 10) * coeficientes[i];
    if (valor >= 10) valor -= 9;
    suma += valor;
  }

  const digitoVerificador = parseInt(cedula[9], 10);
  const decenaSuperior = Math.ceil(suma / 10) * 10;
  const resultado = (decenaSuperior - suma) % 10;

  return resultado === digitoVerificador;
}

export function validarRucEcuador(ruc: string): boolean {
  if (!/^\d{13}$/.test(ruc)) return false;

  const establecimiento = parseInt(ruc.substring(10, 13), 10);
  if (establecimiento < 1) return false;

  const provincia = parseInt(ruc.substring(0, 2), 10);
  if ((provincia < 1 || provincia > 24) && provincia !== 30) return false;

  const tercerDigito = parseInt(ruc[2], 10);

  // 1. Persona Natural (tercer dígito 0..5) -> Módulo 10
  if (tercerDigito < 6) {
    return validarCedulaEcuador(ruc.substring(0, 10));
  }

  // 2. Entidad Pública (tercer dígito 6) -> Módulo 11 (verificador en posición 8)
  if (tercerDigito === 6) {
    const coefPublica = [3, 2, 7, 6, 5, 4, 3, 2];
    let suma = 0;
    for (let i = 0; i < 8; i++) {
      suma += parseInt(ruc[i], 10) * coefPublica[i];
    }
    const residuo = suma % 11;
    const verificador = residuo === 0 ? 0 : 11 - residuo;
    return verificador === parseInt(ruc[8], 10);
  }

  // 3. Sociedad Privada o Extranjera (tercer dígito 9) -> Módulo 11 (verificador en posición 9)
  if (tercerDigito === 9) {
    const coefPrivada = [4, 3, 2, 7, 6, 5, 4, 3, 2];
    let suma = 0;
    for (let i = 0; i < 9; i++) {
      suma += parseInt(ruc[i], 10) * coefPrivada[i];
    }
    const residuo = suma % 11;
    const verificador = residuo === 0 ? 0 : 11 - residuo;
    return verificador === parseInt(ruc[9], 10);
  }

  return false;
}

export function validarIdentificacionSri(
  identificacion: string,
  tipoSri?: string,
): boolean {
  if (!identificacion || typeof identificacion !== 'string') return false;
  const valor = identificacion.trim();

  // Si se especifica el tipo de documento del SRI ('04', '05', '06', '07', '08')
  if (tipoSri) {
    switch (tipoSri) {
      case '04':
        return validarRucEcuador(valor);
      case '05':
        return validarCedulaEcuador(valor);
      case '07':
        return valor === '9999999999999';
      case '06':
      case '08':
        return /^[A-Za-z0-9-]{5,20}$/.test(valor);
      default:
        return false;
    }
  }

  // Si no se pasa tipo explícito (ej. campo identificacionFiscal del vendedor), valida Cédula o RUC
  return validarCedulaEcuador(valor) || validarRucEcuador(valor);
}

/**
 * Decorador @IsIdentificacionEcuador(campoTipoOpcional)
 * Ejemplo 1 (con tipo SRI): @IsIdentificacionEcuador('clienteTipoIdentificacion')
 * Ejemplo 2 (solo Cédula o RUC): @IsIdentificacionEcuador()
 */
export function IsIdentificacionEcuador(
  tipoField?: string,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isIdentificacionEcuador',
      target: object.constructor,
      propertyName,
      constraints: [tipoField],
      options: {
        message:
          'La identificación no cumple con el formato o dígito verificador válido del SRI Ecuador.',
        ...validationOptions,
      },
      validator: {
        validate(value: any, args: ValidationArguments) {
          const [campoTipo] = args.constraints;
          const tipoSri = campoTipo
            ? (args.object as Record<string, any>)[campoTipo]
            : undefined;
          return validarIdentificacionSri(value, tipoSri);
        },
      },
    });
  };
}