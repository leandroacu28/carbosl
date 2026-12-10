import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { MAX_ID } from '../../../common/ids';
import { Trim } from '../../../common/trim';
import {
  normalizeUsername,
  USERNAME_PATTERN,
} from '../../../common/username';

const DNI_PATTERN = /^[0-9]{7,8}$/;

export class CreateUserDto {
  @ApiProperty({ maxLength: 100 })
  @Trim()
  @IsString({ message: 'El nombre debe ser un texto.' })
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  @MaxLength(100, { message: 'El nombre no puede superar los 100 caracteres.' })
  firstName!: string;

  @ApiProperty({ maxLength: 100 })
  @Trim()
  @IsString({ message: 'El apellido debe ser un texto.' })
  @IsNotEmpty({ message: 'El apellido es obligatorio.' })
  @MaxLength(100, {
    message: 'El apellido no puede superar los 100 caracteres.',
  })
  lastName!: string;

  @ApiProperty({ example: '30123456', description: 'Dots are ignored.' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replaceAll('.', '') : value,
  )
  @Matches(DNI_PATTERN, { message: 'El DNI debe tener 7 u 8 dígitos.' })
  @IsString({ message: 'El DNI debe ser un texto.' })
  dni!: string;

  @ApiProperty({ maxLength: 64 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeUsername(value) : value,
  )
  @Matches(USERNAME_PATTERN, {
    message:
      'El usuario debe tener entre 1 y 64 caracteres y solo puede contener letras sin tilde, números, puntos, guiones y guiones bajos.',
  })
  @IsString({ message: 'El usuario debe ser un texto.' })
  username!: string;

  /** Used exactly as received. */
  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString({ message: 'La contraseña debe ser un texto.' })
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(128, {
    message: 'La contraseña no puede superar los 128 caracteres.',
  })
  password!: string;

  @ApiProperty({ enum: Role })
  @IsEnum(Role, { message: 'El rol no es válido.' })
  role!: Role;

  /**
   * Required for EMPLOYEE and must name an active profile. MASTER and ADMIN
   * have none: send null or omit it. The service checks it against the role.
   */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsInt({ message: 'El perfil de permisos no es válido.' })
  @Min(1, { message: 'El perfil de permisos no es válido.' })
  @Max(MAX_ID, { message: 'El perfil de permisos no es válido.' })
  permissionProfileId?: number | null;

  // No initializer: UpdateUserDto would inherit it. Not @IsOptional() either,
  // because it accepts null.
  @ApiPropertyOptional({ default: true })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean({ message: 'El estado debe ser verdadero o falso.' })
  isActive?: boolean;
}
