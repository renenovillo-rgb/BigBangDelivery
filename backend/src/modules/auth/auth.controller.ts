import { Body, Controller, Post, HttpCode, HttpStatus } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RespuestaAutenticacion} from './interfaces/auth.interface';

/** Ventana de 15 minutos para frenar ataques de fuerza bruta sobre credenciales. */
const VENTANA_AUTH_MS = 15 * 60_000;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle({ default: { limit: 10, ttl: VENTANA_AUTH_MS } })
  @Post('registro')
  async registrar(@Body() dto: RegisterDto): Promise<RespuestaAutenticacion> {
    return this.authService.registrar(dto);
  }

  @Throttle({ default: { limit: 5, ttl: VENTANA_AUTH_MS } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(@Body() dto: LoginDto): Promise<RespuestaAutenticacion> {
    return this.authService.login(dto);
  }
}
