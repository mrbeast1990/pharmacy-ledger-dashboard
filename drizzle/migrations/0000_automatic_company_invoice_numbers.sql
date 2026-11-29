CREATE SEQUENCE public.delta_invoice_reference_seq AS bigint START WITH 1;
CREATE SEQUENCE public.yafa_invoice_reference_seq AS bigint START WITH 1;

DO $migration$
DECLARE
  delta_max bigint;
  yafa_max bigint;
BEGIN
  SELECT COALESCE(MAX(substring(reference FROM 2)::bigint), 0)
    INTO delta_max
    FROM public.invoices
   WHERE company_id = 'delta' AND reference ~ '^D[0-9]+$';
  SELECT COALESCE(MAX(substring(reference FROM 2)::bigint), 0)
    INTO yafa_max
    FROM public.invoices
   WHERE company_id = 'yafa' AND reference ~ '^Y[0-9]+$';

  PERFORM setval('public.delta_invoice_reference_seq', GREATEST(delta_max, 1), delta_max > 0);
  PERFORM setval('public.yafa_invoice_reference_seq', GREATEST(yafa_max, 1), yafa_max > 0);
END
$migration$;

CREATE FUNCTION public.assign_invoice_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.reference IS NULL OR btrim(NEW.reference) = '' THEN
    CASE NEW.company_id
      WHEN 'delta' THEN
        NEW.reference := 'D' || lpad(nextval('public.delta_invoice_reference_seq')::text, 4, '0');
      WHEN 'yafa' THEN
        NEW.reference := 'Y' || lpad(nextval('public.yafa_invoice_reference_seq')::text, 4, '0');
      ELSE
        RAISE EXCEPTION 'Unknown invoice company';
    END CASE;
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION public.assign_invoice_reference() FROM PUBLIC;

CREATE TRIGGER invoice_reference_auto
BEFORE INSERT ON public.invoices
FOR EACH ROW
EXECUTE FUNCTION public.assign_invoice_reference();