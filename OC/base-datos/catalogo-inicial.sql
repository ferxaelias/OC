-- Ejemplos opcionales de la primera edición. OC no ejecuta este archivo al preparar ni al iniciar.
-- Las categorías admitidas son Comida, Ropa, Zapatos y Accesorios; Ropa y Zapatos requieren talla.
IF NOT EXISTS (SELECT 1 FROM oc.Productos)
BEGIN
    INSERT oc.Productos (codigo, nombre, categoria, talla, precio, stock, icono) VALUES
        ('AB-001', N'Café molido',        N'Comida',     '',     8500, 24, 'cafe'),
        ('BE-001', N'Agua mineral',       N'Comida',     '',     1800, 48, 'botella'),
        ('SN-001', N'Galletas de avena',  N'Comida',     '',     3200, 18, 'galletas'),
        ('AB-002', N'Arroz blanco',       N'Comida',     '',     2800, 32, 'arroz'),
        ('BE-002', N'Leche entera',       N'Comida',     '',     2750, 16, 'leche'),
        ('SN-002', N'Chocolate amargo',   N'Comida',     '',     3450,  5, 'chocolate'),
        ('HO-001', N'Jabón de manos',     N'Accesorios', '',     4200, 12, 'jabon'),
        ('BE-003', N'Refresco de limón',  N'Comida',     '',     2000, 28, 'lata'),
        ('RO-001', N'Tenis urbanas',      N'Zapatos',    N'42',  45000,  6, 'zapato'),
        ('RO-002', N'Playera básica',     N'Ropa',       N'M',   19900, 10, 'camisa'),
        ('AC-001', N'Reloj de pulsera',   N'Accesorios', '',     35000,  3, 'reloj'),
        ('AC-002', N'Servilletas',        N'Accesorios', '',     2250,  4, 'caja');
END;
