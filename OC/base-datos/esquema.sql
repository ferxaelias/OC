IF SCHEMA_ID(N'oc') IS NULL EXEC(N'CREATE SCHEMA oc');
GO
IF OBJECT_ID(N'oc.Usuarios', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Usuarios (
        id int IDENTITY PRIMARY KEY,
        usuario varchar(30) NOT NULL UNIQUE,
        nombre nvarchar(80) NOT NULL,
        rol varchar(10) NOT NULL CHECK (rol IN ('admin', 'empleado')),
        clave varchar(180) NOT NULL
    );
END;

IF OBJECT_ID(N'oc.Sesiones', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Sesiones (
        token char(64) PRIMARY KEY,
        usuario_id int NOT NULL REFERENCES oc.Usuarios(id),
        vence datetime2(3) NOT NULL
    );
    CREATE INDEX IX_Sesiones_vence ON oc.Sesiones(vence);
END;

IF OBJECT_ID(N'oc.Productos', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Productos (
        id int IDENTITY PRIMARY KEY,
        codigo varchar(32) NOT NULL UNIQUE,
        nombre nvarchar(90) NOT NULL,
        categoria nvarchar(24) NOT NULL,
        precio int NOT NULL CHECK (precio BETWEEN 1 AND 9999999),
        stock int NOT NULL CHECK (stock BETWEEN 0 AND 999999),
        icono varchar(16) NOT NULL DEFAULT 'caja',
        version rowversion NOT NULL
    );
END;

IF OBJECT_ID(N'oc.Ventas', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Ventas (
        id int IDENTITY PRIMARY KEY,
        usuario_id int NOT NULL REFERENCES oc.Usuarios(id),
        fecha datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        metodo varchar(10) NOT NULL CHECK (metodo IN ('efectivo', 'tarjeta')),
        total int NOT NULL CHECK (total > 0),
        recibido int NOT NULL,
        clave uniqueidentifier NOT NULL,
        firma char(64) NOT NULL,
        CONSTRAINT UQ_Ventas_peticion UNIQUE (usuario_id, clave),
        CONSTRAINT CK_Ventas_pago CHECK (recibido >= total)
    );
    CREATE INDEX IX_Ventas_usuario_id ON oc.Ventas(usuario_id, id DESC);
END;

IF OBJECT_ID(N'oc.Detalles', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Detalles (
        venta_id int NOT NULL REFERENCES oc.Ventas(id),
        producto_id int NOT NULL REFERENCES oc.Productos(id),
        codigo varchar(32) NOT NULL,
        nombre nvarchar(90) NOT NULL,
        precio int NOT NULL CHECK (precio > 0),
        cantidad int NOT NULL CHECK (cantidad BETWEEN 1 AND 999),
        PRIMARY KEY (venta_id, producto_id)
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'oc.Ventas') AND name = 'IX_Ventas_fecha')
    CREATE INDEX IX_Ventas_fecha ON oc.Ventas(fecha) INCLUDE (metodo, total);
IF COL_LENGTH(N'oc.Productos', 'foto') IS NULL
    ALTER TABLE oc.Productos ADD foto varbinary(max) NULL, foto_hash char(64) NULL;
IF COL_LENGTH(N'oc.Productos', 'archivado') IS NULL
    ALTER TABLE oc.Productos ADD archivado bit NOT NULL CONSTRAINT DF_Productos_archivado DEFAULT (0) WITH VALUES;
IF COL_LENGTH(N'oc.Productos', 'codigo_archivado') IS NULL
    ALTER TABLE oc.Productos ADD codigo_archivado varchar(32) NULL;
IF COL_LENGTH(N'oc.Productos', 'talla') IS NULL
    ALTER TABLE oc.Productos ADD talla nvarchar(20) NOT NULL CONSTRAINT DF_Productos_talla DEFAULT ('') WITH VALUES;
IF COL_LENGTH(N'oc.Productos', 'garantia') IS NULL
    ALTER TABLE oc.Productos ADD garantia int NOT NULL CONSTRAINT DF_Productos_garantia DEFAULT (0) WITH VALUES;
GO
IF COL_LENGTH(N'oc.Ventas', 'cliente') IS NULL
    ALTER TABLE oc.Ventas ADD cliente nvarchar(90) NULL, referencia nvarchar(80) NULL, nota nvarchar(160) NULL;
IF (SELECT max_length FROM sys.columns WHERE object_id = OBJECT_ID(N'oc.Ventas') AND name = 'metodo') < 15
    ALTER TABLE oc.Ventas ALTER COLUMN metodo varchar(15) NOT NULL;
-- Amplía los métodos de pago conservando el CHECK existente.
DECLARE @ck_metodo sysname = (SELECT cc.name FROM sys.check_constraints cc
    WHERE cc.parent_object_id = OBJECT_ID(N'oc.Ventas') AND cc.parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'oc.Ventas'), 'metodo', 'ColumnId'));
IF @ck_metodo IS NOT NULL
BEGIN
    DECLARE @sql_ck nvarchar(400) = N'ALTER TABLE oc.Ventas DROP CONSTRAINT ' + QUOTENAME(@ck_metodo);
    EXEC(@sql_ck);
END
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'oc.Ventas') AND name = 'CK_Ventas_metodo')
    ALTER TABLE oc.Ventas ADD CONSTRAINT CK_Ventas_metodo CHECK (metodo IN ('efectivo', 'tarjeta', 'transferencia', 'otro'));
GO
-- Migra el catálogo de la primera edición a las cuatro categorías generales.
UPDATE oc.Productos SET categoria = 'Comida'
WHERE categoria IN ('Abarrotes', 'Bebidas', 'Snacks');
UPDATE oc.Productos SET categoria = 'Zapatos', talla = 'Única'
WHERE categoria = 'Otros' AND (nombre LIKE '%zapato%' OR nombre LIKE '%tenis%' OR nombre LIKE '%tenis%' OR nombre LIKE '%bota%' OR nombre LIKE '%sandalia%' OR nombre LIKE '%calzado%' OR nombre LIKE '%shoe%');
UPDATE oc.Productos SET categoria = 'Accesorios'
WHERE categoria IN ('Otros', 'Hogar');
UPDATE oc.Productos SET categoria = 'Comida' WHERE categoria NOT IN ('Comida', 'Ropa', 'Zapatos', 'Accesorios');
GO
IF OBJECT_ID(N'oc.Monedas', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Monedas (
        codigo char(3) PRIMARY KEY,
        nombre nvarchar(40) NOT NULL,
        simbolo nvarchar(8) NOT NULL,
        tasa decimal(18, 8) NOT NULL CHECK (tasa > 0),
        actualizado datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;
IF NOT EXISTS (SELECT 1 FROM oc.Monedas)
BEGIN
    -- Unidades de cada moneda por 1 MXN. El administrador puede corregirlas en Configuración > Monedas.
    INSERT oc.Monedas (codigo, nombre, simbolo, tasa) VALUES
        ('MXN', N'Peso mexicano',          N'$',    1),
        ('USD', N'Dólar estadounidense',  N'$',    0.05200000),
        ('EUR', N'Euro',                   N'€',    0.04780000),
        ('GTQ', N'Quetzal guatemalteco',   N'Q',    0.40500000),
        ('HNL', N'Lempira hondureño',      N'L',    1.32000000),
        ('NIO', N'Córdoba nicaragüense',   N'C$',   1.93000000),
        ('CRC', N'Colón costarricense',    N'₡',    40.00000000),
        ('PAB', N'Balboa panameño',        N'B/.',  0.05200000),
        ('BZD', N'Dólar beliceño',         N'BZ$',  0.10400000),
        ('JMD', N'Dólar jamaiquino',       N'J$',   8.15000000),
        ('TTD', N'Dólar Trinidad',         N'TT$',  0.35300000),
        ('BSD', N'Dólar bahameño',         N'BS$',  0.05200000),
        ('BBD', N'Dólar Barbados',         N'Bds$', 0.10400000),
        ('KYD', N'Dólar Cayman',           N'CI$',  0.04330000),
        ('XCD', N'Dólar del Caribe',       N'EC$',  0.14060000),
        ('FJD', N'Dólar fiyiano',          N'FJ$',  0.11800000),
        ('SBD', N'Dólar Salomón',          N'SI$',  0.43000000),
        ('TOP', N'Pa''anga tongana',       N'T$',   0.12300000),
        ('WST', N'Tala samoano',           N'WS$',  0.14000000),
        ('VUV', N'Vatu vanuatuano',        N'VT',   6.15000000),
        ('PGK', N'Kina papú',              N'K',    0.19200000),
        ('COP', N'Peso colombiano',        N'$',    215.00000000),
        ('PEN', N'Sol peruano',            N'S/',   0.18500000),
        ('BOB', N'Boliviano',              N'Bs',   0.36000000),
        ('PYG', N'Guaraní paraguayo',      N'₲',    375.00000000),
        ('UYU', N'Peso uruguayo',          N'$U',   2.15000000),
        ('ARS', N'Peso argentino',         N'$',    61.00000000),
        ('CLP', N'Peso chileno',           N'$',    47.00000000),
        ('BRL', N'Real brasileño',         N'R$',   0.27000000),
        ('DOP', N'Peso dominicano',        N'RD$',  3.15000000),
        ('CAD', N'Dólar canadiense',       N'C$',   0.07300000),
        ('AUD', N'Dólar australiano',      N'A$',   0.08000000),
        ('NZD', N'Dólar neozelandés',      N'NZ$',  0.08900000),
        ('JPY', N'Yen japonés',            N'¥',    8.20000000),
        ('KRW', N'Won surcoreano',         N'₩',    76.00000000),
        ('CNY', N'Yuan chino',             N'¥',    0.37500000),
        ('HKD', N'Dólar hongkonés',        N'HK$',  0.40600000),
        ('SGD', N'Dólar singapurense',     N'S$',   0.07000000),
        ('INR', N'Rupia india',            N'₹',    4.85000000),
        ('PHP', N'Peso filipino',          N'₱',    3.05000000),
        ('THB', N'Baht tailandés',         N'฿',    1.78000000),
        ('IDR', N'Rupia indonesia',        N'Rp',   870.00000000),
        ('MYR', N'Ringgit malayo',         N'RM',   0.23000000),
        ('VND', N'Dong vietnamita',        N'₫',    1350.00000000),
        ('GBP', N'Libra esterlina',        N'£',    0.04100000),
        ('CHF', N'Franco suizo',           N'CHF',  0.04400000),
        ('SEK', N'Corona sueca',           N'kr',   0.54500000),
        ('NOK', N'Corona noruega',         N'kr',   0.57500000),
        ('DKK', N'Corona danesa',          N'kr',   0.35500000),
        ('PLN', N'Zloty polaco',           N'zł',   0.22000000),
        ('CZK', N'Corona checa',           N'Kč',   1.18000000),
        ('HUF', N'Forinto húngaro',        N'Ft',   20.50000000),
        ('RON', N'Leu rumano',             N'lei',  0.26200000),
        ('TRY', N'Lira turca',             N'₺',    2.15000000),
        ('RUB', N'Rublo ruso',             N'₽',    4.40000000),
        ('ZAR', N'Rand sudafricano',       N'R',    0.95000000),
        ('ILS', N'Shekel israelí',         N'₪',    0.16000000),
        ('AED', N'Dírham emiratí',         N'AED',  0.19100000),
        ('SAR', N'Riyal saudí',            N'SR',   0.19500000),
        ('QAR', N'Riyal catarí',           N'QR',   0.18900000),
        ('KWD', N'Dinar kuwaití',          N'KD',   0.01600000),
        ('BHD', N'Dinar bahreiní',         N'BD',   0.01960000),
        ('OMR', N'Rial omaní',             N'OMR',  0.02000000),
        ('JOD', N'Dinar jordano',          N'JD',   0.03690000),
        ('EGP', N'Libra egipcia',          N'E£',   2.65000000),
        ('MAD', N'Dírham marroquí',        N'DH',   0.52500000),
        ('TND', N'Dinar tunecino',         N'TD',   0.16000000),
        ('PKR', N'Rupia paquistaní',       N'₨',    14.60000000),
        ('BDT', N'Taka bangladesí',        N'৳',    13.10000000),
        ('LKR', N'Rupia de Sri Lanka',     N'Rs',   17.40000000),
        ('NPR', N'Rupia nepalesa',         N'₨',    7.35000000),
        ('MMK', N'Kyat birmano',           N'K',    110.00000000),
        ('KHR', N'Riel camboyano',         N'៛',    215.00000000),
        ('LAK', N'Kip laosiano',           N'₭',    5500.00000000),
        ('MNT', N'Tugrik mongol',          N'₮',    365.00000000),
        ('KZT', N'Tenge kazajo',           N'₸',    23.50000000),
        ('GEL', N'Lari georgiano',         N'₾',    0.14200000),
        ('UAH', N'Grivna ucraniana',       N'₴',    46.00000000),
        ('AZN', N'Manat azerbaiyano',      N'₼',    0.08800000),
        ('AMD', N'Dram armenio',           N'֏',    22.50000000),
        ('MDL', N'Leu moldavo',            N'L',    0.91000000);
END;
GO
IF OBJECT_ID(N'oc.Sistema', N'U') IS NULL
BEGIN
    CREATE TABLE oc.Sistema (
        id tinyint PRIMARY KEY CHECK (id = 1),
        encendido bit NOT NULL,
        actualizado datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;
IF NOT EXISTS (SELECT 1 FROM oc.Sistema WHERE id = 1)
BEGIN
    -- Una caja nueva espera al administrador; una tienda con ventas sigue operando.
    INSERT oc.Sistema (id, encendido)
    SELECT 1, CASE WHEN EXISTS (SELECT 1 FROM oc.Ventas) THEN 1 ELSE 0 END;
END;
GO
CREATE OR ALTER PROCEDURE oc.RegistrarVenta
    @usuario int, @clave uniqueidentifier, @firma char(64),
    @metodo varchar(15), @recibido int, @lineas nvarchar(max),
    @cliente nvarchar(90) = NULL, @referencia nvarchar(80) = NULL, @nota nvarchar(160) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @venta int, @original char(64), @total bigint;
        SELECT @venta = id, @original = firma
        FROM oc.Ventas WITH (UPDLOCK, HOLDLOCK, INDEX(UQ_Ventas_peticion))
        WHERE usuario_id = @usuario AND clave = @clave;

        IF @venta IS NOT NULL
        BEGIN
            IF @original <> @firma THROW 51001, 'Peticion reutilizada con otros datos.', 1;
            COMMIT;
            SELECT @venta AS id;
            RETURN;
        END;

        -- Un ticket ya confirmado puede recuperarse en pausa. Para uno nuevo,
        -- el bloqueo compartido mantiene vigente el permiso hasta el COMMIT.
        IF NOT EXISTS (SELECT 1 FROM oc.Sistema WITH (HOLDLOCK) WHERE id = 1 AND encendido = 1)
            THROW 51007, 'Los cobros estan en pausa.', 1;

        DECLARE @pedido TABLE (id int PRIMARY KEY, cantidad int NOT NULL, precio int NOT NULL);
        INSERT @pedido SELECT id, cantidad, precio FROM OPENJSON(@lineas)
            WITH (id int '$.id', cantidad int '$.cantidad', precio int '$.precio');

        -- Reserva las existencias hasta guardar tanto el ticket como el descuento de stock.
        DECLARE @detalle TABLE (
            id int PRIMARY KEY, codigo varchar(32), nombre nvarchar(90),
            precio int, stock int, cantidad int, esperado int
        );
        INSERT @detalle
        SELECT p.id, p.codigo, p.nombre, p.precio, p.stock, l.cantidad, l.precio
        FROM oc.Productos p WITH (UPDLOCK, HOLDLOCK)
        INNER JOIN @pedido l ON l.id = p.id WHERE p.archivado = 0;

        IF NOT EXISTS (SELECT 1 FROM @pedido) OR
            (SELECT COUNT(*) FROM @detalle) <> (SELECT COUNT(*) FROM @pedido)
            THROW 51002, 'Producto no disponible.', 1;
        IF EXISTS (SELECT 1 FROM @detalle WHERE cantidad NOT BETWEEN 1 AND 999 OR cantidad > stock)
            THROW 51003, 'Stock insuficiente.', 1;
        IF EXISTS (SELECT 1 FROM @detalle WHERE precio <> esperado)
            THROW 51004, 'El precio ha cambiado.', 1;
        SELECT @total = SUM(CAST(precio AS bigint) * cantidad) FROM @detalle;
        IF @total > 2000000000 THROW 51005, 'Total fuera de rango.', 1;
        IF @metodo <> 'efectivo' SET @recibido = CONVERT(int, @total);
        IF @recibido IS NULL OR @recibido < @total THROW 51006, 'El pago no cubre el total.', 1;

        INSERT oc.Ventas (usuario_id, metodo, total, recibido, clave, firma, cliente, referencia, nota)
        VALUES (@usuario, @metodo, @total, @recibido, @clave, @firma, @cliente, @referencia, @nota);
        SET @venta = CONVERT(int, SCOPE_IDENTITY());
        INSERT oc.Detalles (venta_id, producto_id, codigo, nombre, precio, cantidad)
        SELECT @venta, id, codigo, nombre, precio, cantidad FROM @detalle;
        UPDATE p SET stock = p.stock - d.cantidad
        FROM oc.Productos p INNER JOIN @detalle d ON d.id = p.id;

        COMMIT;
        SELECT @venta AS id;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        THROW;
    END CATCH;
END;
