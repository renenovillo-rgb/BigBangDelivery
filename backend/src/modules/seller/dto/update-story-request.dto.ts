import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateStoryRequestDto } from './create-story-request.dto';

export class UpdateStoryRequestDto extends PartialType(
  OmitType(CreateStoryRequestDto, ['productoId'] as const),
) {}