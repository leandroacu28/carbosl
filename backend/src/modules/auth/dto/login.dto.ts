import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import {
  normalizeUsername,
  USERNAME_PATTERN,
} from '../../../common/username';

export class LoginDto {
  @ApiProperty({ maxLength: 64 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeUsername(value) : value,
  )
  @Matches(USERNAME_PATTERN, {
    message:
      'El usuario solo puede contener letras sin tilde, números, puntos, guiones y guiones bajos.',
  })
  @IsString({ message: 'El usuario debe ser un texto.' })
  @IsNotEmpty({ message: 'El usuario es obligatorio.' })
  @MaxLength(64, { message: 'El usuario no puede superar los 64 caracteres.' })
  username!: string;

  @ApiProperty({ maxLength: 128 })
  @IsString({ message: 'La contraseña debe ser un texto.' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria.' })
  @MaxLength(128, {
    message: 'La contraseña no puede superar los 128 caracteres.',
  })
  password!: string;
}
