import nodemailer from "nodemailer";
import { getSettings } from "@/lib/settings";

export async function sendPasswordReset(email: string, link: string) {
  const { smtp } = await getSettings();
  if (!smtp.host) {
    if (process.env.NODE_ENV !== "production") console.info(`[dev] Enlace de recuperación para ${email}: ${link}`);
    else console.error("SMTP sin configurar: no se pudo enviar el correo de recuperación");
    return;
  }
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
  });
  await transport.sendMail({
    from: smtp.from || smtp.user,
    to: email,
    subject: "Restablece tu contraseña",
    text: `Usa este enlace para restablecer tu contraseña. Caduca en 1 hora.\n\n${link}\n\nSi no lo solicitaste, ignora este correo.`,
  });
}
