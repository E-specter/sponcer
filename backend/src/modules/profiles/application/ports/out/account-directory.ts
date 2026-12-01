export interface DirectoryAccount {
  userId: string;
  email: string;
  /** `null`: el usuario existe pero aún no completó su registro. */
  kind: 'company' | 'influencer' | null;
  /** Empresa del usuario (solo cuentas Empresa). */
  companyId: string | null;
}

/** Cuentas por correo (solo para administradores; en real consulta auth.users, accounts y companies). */
export interface AccountDirectory {
  findByEmail(email: string): Promise<DirectoryAccount | null>;
  /** userId -> correo, solo de los ids pedidos que existan. */
  emailsOf(userIds: string[]): Promise<Map<string, string>>;
}
