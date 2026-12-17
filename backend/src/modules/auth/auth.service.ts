import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { User } from '../users/entities/user.entity';
import { RespuestaAutenticacion } from './interfaces/auth.interface';

const MENSAJE_CEDULA_DUPLICADA =
  'Ya existe una cuenta con esta cédula o RUC. Inicia sesión con ella.';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  async registrar(dto: RegisterDto): Promise<RespuestaAutenticacion> {
    if ((dto.rol as string) === 'administrador') {
      throw new ConflictException(
        'No está permitido registrarse con rol de administrador',
      );
    }

    const existe = await this.userRepository.findOne({
      where: { email: dto.email },
    });
    if (existe) {
      throw new ConflictException(
        'El correo electrónico ya se encuentra registrado',
      );
    }

    const cedulaUsada = await this.userRepository.exists({
      where: { numeroCedula: dto.numeroCedula },
    });
    if (cedulaUsada) {
      throw new ConflictException(MENSAJE_CEDULA_DUPLICADA);
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const nuevoUsuario = this.userRepository.create({
      numeroCedula: dto.numeroCedula,
      nombres: dto.nombres,
      apellidos: dto.apellidos,
      email: dto.email,
      telefono: dto.telefono,
      password: passwordHash,
      rol: dto.rol,
      estado: 'activo',
      direccionPrincipal: dto.direccionPrincipal || '',
      fechaConsentimientoLopdp: new Date(),
    });

    try {
      await this.userRepository.save(nuevoUsuario);
    } catch (error) {
      // Dos registros simultáneos con el mismo correo o cédula: lo detecta el índice único.
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          'Ya existe una cuenta con este correo electrónico o esta cédula/RUC.',
        );
      }
      throw error;
    }

    const payload = {
      sub: nuevoUsuario.id,
      email: nuevoUsuario.email,
      rol: nuevoUsuario.rol,
    };
    const tokenAcceso = this.jwtService.sign(payload);

    return {
      tokenAcceso,
      usuario: {
        id: nuevoUsuario.id,
        numeroCedula: nuevoUsuario.numeroCedula,
        nombres: nuevoUsuario.nombres,
        apellidos: nuevoUsuario.apellidos,
        email: nuevoUsuario.email,
        telefono: nuevoUsuario.telefono,
        rol: nuevoUsuario.rol,
        estado: nuevoUsuario.estado,
        direccionPrincipal: nuevoUsuario.direccionPrincipal,
        fechaCreacion: nuevoUsuario.fechaCreacion.toISOString(),
      },
    };
  }

  async login(dto: LoginDto): Promise<RespuestaAutenticacion> {
    const usuario = await this.userRepository.findOne({
      where: { email: dto.email },
      select: {
        id: true,
        numeroCedula: true,
        nombres: true,
        apellidos: true,
        email: true,
        telefono: true,
        password: true,
        rol: true,
        estado: true,
        direccionPrincipal: true,
        fechaCreacion: true,
      },
    });
    if (!usuario) {
      throw new UnauthorizedException('Credenciales de acceso incorrectas');
    }

    const esPasswordValida = await bcrypt.compare(
      dto.password,
      usuario.password,
    );
    if (!esPasswordValida) {
      throw new UnauthorizedException('Credenciales de acceso incorrectas');
    }

    if (usuario.estado !== 'activo') {
      throw new UnauthorizedException('Tu cuenta se encuentra suspendida o inactiva');
    }

    const payload = {
      sub: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
    };
    const tokenAcceso = this.jwtService.sign(payload);

    return {
      tokenAcceso,
      usuario: {
        id: usuario.id,
        numeroCedula: usuario.numeroCedula,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        email: usuario.email,
        telefono: usuario.telefono,
        rol: usuario.rol,
        estado: usuario.estado,
        direccionPrincipal: usuario.direccionPrincipal,
        fechaCreacion: usuario.fechaCreacion.toISOString(),
      },
    };
  }
}