export interface IDepartment {
  name: string;
  slug: string;
  description: string;
  icon: string;
  isActive: boolean;
  displayOrder: number;
  /** Verified, active doctors in this department — added by the list query. */
  doctorCount?: number;
  createdAt?: Date;
  updatedAt?: Date;
}
