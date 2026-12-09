import { PartialType } from '@nestjs/swagger';
import { CreateUserDto } from './create-user.dto';

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateUserDto extends PartialType(CreateUserDto, {
  skipNullProperties: false,
}) {}
