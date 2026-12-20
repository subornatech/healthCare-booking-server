
export type OperatorType = "Doctor" | "Clinic";

export interface IOperator {
  // Common fields
  userId: string;
  operatorType: OperatorType;
  name: string;
  email: string;
  phone: string;
  profileImage?: string;
  bio?: string;
  address?: string;
  city: string;
  country: string;

  // Doctor fields
  specialization?: string;
  experience?: number;
  consultationFee?: number;

  // Clinic fields
  clinicName?: string;
  services?: string[];
  openHours?: string;
  closeHours?: string;

  // Timestamps
  createdAt?: Date;
  updatedAt?: Date;
}
