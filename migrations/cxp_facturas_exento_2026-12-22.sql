-- Agrega soporte para facturas mixtas (parte exenta/exonerada + parte gravada)
-- en cxp_facturas según LIVA Art. 18 y Providencia SNAT/2025/000054 Art. 3 y 16.
-- 22/12/2026
alter table if exists public.cxp_facturas
  add column if not exists exento_bs numeric(14,2) not null default 0;

comment on column public.cxp_facturas.exento_bs is
  'Porción exenta o exonerada de IVA (Compras sin derecho a crédito fiscal) en facturas mixtas. Total Compra c/IVA = exento_bs + base_bs + iva_bs.';
