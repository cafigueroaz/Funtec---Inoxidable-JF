// Entrada de la documentación (solo desarrollo; ver openapi.ts). server.ts la carga con import() dinámico.
import { Router, type RequestHandler } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiDocument } from './openapi.js';

/**
 * Router de la documentación: `/` (Swagger UI) y `/openapi.json`. Lleva su propia CSP (Swagger UI
 * carga sus scripts desde el mismo origen; sin scripts en línea) y se monta antes del helmet general.
 */
export function createDocsHandler(): RequestHandler {
  const document = buildOpenApiDocument();
  const router = Router();

  router.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          // En http://localhost, upgrade-insecure-requests rompe la carga de los archivos en algunos navegadores.
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  router.get('/openapi.json', (_req, res) => {
    res.json(document);
  });

  // Sin la barra final, las rutas relativas de los archivos de Swagger UI apuntarían a otra carpeta.
  router.get('/', (req, res, next) => {
    if (req.originalUrl.split('?')[0]?.endsWith('/')) {
      next();
      return;
    }
    res.redirect(302, `${req.baseUrl}/`);
  });

  router.use('/', swaggerUi.serveFiles(document), swaggerUi.setup(document));
  return router;
}
