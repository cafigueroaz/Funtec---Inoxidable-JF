#!/bin/sh
# Crea los dos roles y las dos bases del proyecto. Sin contraseñas en el repositorio:
# llegan por variables de entorno.
#
# - Docker: lo ejecuta la imagen de PostgreSQL la primera vez (volumen vacío).
# - CI:     sh db/init/01-init.sh, con PGHOST, PGUSER y PGPASSWORD del servidor de prueba.
#
# Roles (de todo el servidor):
#   funtec_admin  dueño del esquema; migraciones, seed y scripts locales. CREATEDB para la base sombra.
#   funtec_app    la API y el worker; sus permisos exactos los da la migración (GRANT por columna).
set -eu

: "${FUNTEC_ADMIN_PASSWORD:?falta FUNTEC_ADMIN_PASSWORD}"
: "${FUNTEC_APP_PASSWORD:?falta FUNTEC_APP_PASSWORD}"

psql -v ON_ERROR_STOP=1 \
  -v admin_pw="$FUNTEC_ADMIN_PASSWORD" \
  -v app_pw="$FUNTEC_APP_PASSWORD" \
  --dbname postgres <<'SQL'
CREATE ROLE funtec_admin LOGIN CREATEDB PASSWORD :'admin_pw';
CREATE ROLE funtec_app LOGIN PASSWORD :'app_pw';

CREATE DATABASE funtec_dev OWNER funtec_admin;
CREATE DATABASE funtec_test OWNER funtec_admin;

REVOKE ALL ON DATABASE funtec_dev FROM PUBLIC;
REVOKE ALL ON DATABASE funtec_test FROM PUBLIC;
GRANT CONNECT ON DATABASE funtec_dev TO funtec_app;
GRANT CONNECT ON DATABASE funtec_test TO funtec_app;
SQL
