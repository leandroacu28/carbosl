import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Trim } from './trim';

const PAGE_MESSAGE = { message: 'La página no es válida.' };
const PAGE_SIZE_MESSAGE = {
  message: 'El tamaño de página debe estar entre 1 y 100.',
};

/** Pagination and free-text search shared by the list endpoints. */
export class PageQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt(PAGE_MESSAGE)
  @Min(1, PAGE_MESSAGE)
  // Keeps the offset within range for the database.
  @Max(1_000_000, PAGE_MESSAGE)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt(PAGE_SIZE_MESSAGE)
  @Min(1, PAGE_SIZE_MESSAGE)
  @Max(100, PAGE_SIZE_MESSAGE)
  pageSize: number = 20;

  @ApiPropertyOptional({ description: 'Every word must match.' })
  @IsOptional()
  @Trim()
  @IsString({ message: 'La búsqueda debe ser un texto.' })
  search?: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
