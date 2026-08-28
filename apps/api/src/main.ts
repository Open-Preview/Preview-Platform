import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS for dashboard (port 5173 is Vite dev server)
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  });

  await app.listen(3001);
  console.log("API listening on port 3001");
}
bootstrap();
