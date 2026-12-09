import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { MAX_ID } from '../../../common/ids';

const ATTRIBUTE_MESSAGE = { message: 'El atributo no es válido.' };
const REQUIRED_MESSAGE = {
  message: 'El campo obligatorio debe ser verdadero o falso.',
};

/** Templates are small; this only bounds the request. */
export const MAX_TEMPLATE_ATTRIBUTES = 500;

export class AddSectorAttributeDto {
  @ApiProperty()
  @IsInt(ATTRIBUTE_MESSAGE)
  @Min(1, ATTRIBUTE_MESSAGE)
  @Max(MAX_ID, ATTRIBUTE_MESSAGE)
  attributeId!: number;

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean(REQUIRED_MESSAGE)
  required?: boolean;
}

export class UpdateSectorAttributeDto {
  @ApiProperty()
  @IsBoolean(REQUIRED_MESSAGE)
  required!: boolean;
}

export class ReorderSectorAttributesDto {
  /** Every attribute of the template, in the new order. */
  @ApiProperty({ type: [Number] })
  @IsArray({ message: 'El orden debe ser una lista de atributos.' })
  @ArrayMaxSize(MAX_TEMPLATE_ATTRIBUTES, ATTRIBUTE_MESSAGE)
  @IsInt({ each: true, ...ATTRIBUTE_MESSAGE })
  @Min(1, { each: true, ...ATTRIBUTE_MESSAGE })
  @Max(MAX_ID, { each: true, ...ATTRIBUTE_MESSAGE })
  attributeIds!: number[];
}
