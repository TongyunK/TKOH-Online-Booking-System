import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class SubmitPendingUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  corpId!: string;

  @IsOptional()
  @IsString()
  firstName?: string;

  @IsString()
  @MinLength(1)
  lastName!: string;

  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Employee No. must be exactly 6 digits',
  })
  employeeNo!: string;

  @IsOptional()
  @IsString()
  rank?: string;

  @IsString()
  @MinLength(1)
  department!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  @Matches(/^\d{8}$/, {
    message: 'Contact No. must be exactly 8 digits',
  })
  contactNo!: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  carPlateNo?: string;
}
