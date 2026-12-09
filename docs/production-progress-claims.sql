/*
  Progress Claims: load LPO AII-PO-000019513-1 with its October and November claims, certified and linked to the
  tax invoices already in production (INV-00001 and INV-00002).

  The figures and BOQ lines are the ones entered through the Progress Claims screen and checked against the client's
  proforma invoices: October 887.04 m2 (AED 106,444.80 + VAT = 111,767.04), November 1,964.16 m2 (AED 235,699.20 + VAT
  = 247,484.16). Company details on the claim documents come from this database's Settings.

  Safe to run: it stops without changing anything if the LPO is already there, an invoice is missing, cancelled, or
  for a different amount, or November's certificate reference is unknown. Everything is one transaction.

  Before running: take a database backup, and check the three settings below.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @DryRun bit             = 1;                 -- 1: show what would be loaded, then undo it all. 0: keep it.
DECLARE @By nvarchar(100)        = N'admin';          -- the user name recorded as having entered the claims
DECLARE @OctCertified date       = '2026-11-07';      -- date of the October payment certificate
DECLARE @NovPcRef nvarchar(80)   = N'';               -- November's PC ref; leave empty to use the one saved on INV-00002
DECLARE @NovCertified date       = NULL;              -- November's certificate date; NULL uses INV-00002's invoice date

DECLARE @LpoNumber nvarchar(80)  = N'AII-PO-000019513-1';
DECLARE @OctPcRef nvarchar(80)   = N'AII-PO-000019513-P1';
DECLARE @Now datetime2           = SYSUTCDATETIME();

BEGIN TRANSACTION;

IF EXISTS (SELECT 1 FROM ProgressLpos WHERE LpoNumber = @LpoNumber)
    THROW 50001, 'LPO AII-PO-000019513-1 is already in Progress Claims. Nothing was changed.', 1;

-- The two invoices already raised.
DECLARE @Inv1 int, @Inv1Sub decimal(18,2), @Inv1Status nvarchar(20), @Inv1Client int;
DECLARE @Inv2 int, @Inv2Sub decimal(18,2), @Inv2Status nvarchar(20), @Inv2Client int, @Inv2PcRef nvarchar(80), @Inv2Date date;
SELECT @Inv1 = Id, @Inv1Sub = SubTotal, @Inv1Status = Status, @Inv1Client = ClientId FROM Invoices WHERE Number = N'INV-00001';
SELECT @Inv2 = Id, @Inv2Sub = SubTotal, @Inv2Status = Status, @Inv2Client = ClientId, @Inv2PcRef = PcRef, @Inv2Date = InvoiceDate
FROM Invoices WHERE Number = N'INV-00002';
IF @Inv1 IS NULL OR @Inv2 IS NULL THROW 50002, 'INV-00001 or INV-00002 was not found. Nothing was changed.', 1;
IF @Inv1Status = N'Cancelled' OR @Inv2Status = N'Cancelled' THROW 50003, 'INV-00001 or INV-00002 is cancelled. Nothing was changed.', 1;
IF @Inv1Sub <> 106444.80 THROW 50004, 'INV-00001 is not AED 106,444.80 before VAT. Nothing was changed.', 1;
IF @Inv2Sub <> 235699.20 THROW 50005, 'INV-00002 is not AED 235,699.20 before VAT. Nothing was changed.', 1;
IF EXISTS (SELECT 1 FROM ProgressClaims WHERE InvoiceId IN (@Inv1, @Inv2))
    THROW 50006, 'INV-00001 or INV-00002 already belongs to a progress claim. Nothing was changed.', 1;

SET @NovPcRef = COALESCE(NULLIF(LTRIM(RTRIM(@NovPcRef)), N''), NULLIF(LTRIM(RTRIM(@Inv2PcRef)), N''));
IF @NovPcRef IS NULL
    THROW 50007, 'November''s certificate reference is unknown: INV-00002 has no PC ref. Set @NovPcRef at the top and run again. Nothing was changed.', 1;
SET @NovCertified = COALESCE(@NovCertified, @Inv2Date);

-- The client: the one INV-00001 was raised for, else found by name.
DECLARE @ClientId int = COALESCE(@Inv1Client, @Inv2Client,
    (SELECT TOP 1 Id FROM InvoiceClients WHERE Name = N'ADVANCED INNOVATIVE INDUSTRIES - FZE'));
IF @ClientId IS NULL
    THROW 50008, 'The client ADVANCED INNOVATIVE INDUSTRIES - FZE was not found among invoice clients. Nothing was changed.', 1;

-- The project, as Site Progress knows it; added if Site Progress has no such project yet.
DECLARE @ProjectId int = (SELECT TOP 1 Id FROM SiteProjects WHERE Name = N'One By Binghatti');
IF @ProjectId IS NULL
BEGIN
    INSERT INTO SiteProjects (Name, IsActive) VALUES (N'ONE BY BINGHATTI', 1);
    SET @ProjectId = SCOPE_IDENTITY();
END;

-- The LPO: 4,250 m2 at AED 120, 15% alignment of outer frames and 85% installation, 26 shutter types of 2400 x 3300.
INSERT INTO ProgressLpos (ProjectId, ClientId, LpoNumber, LpoDate, SectionTitle, Scope, LpoQty, Rate, Stage1Label, Stage1Percent,
    Stage2Label, DefaultWidth, DefaultHeight, Reviewer, OpeningQty1, OpeningQty2, FirstSequence, FloorsJson, IsActive, CreatedBy, CreatedUtc, UpdatedUtc)
VALUES (@ProjectId, @ClientId, @LpoNumber, '2026-10-19', N'SLIDING DOOR SHUTTER', N'Installation of Sliding Door Shutter', 4250, 120,
    N'Alignment of outer frames', 15, N'Installation of shutters with glass', 2400, 3300, N'Binghatti Project manager / Site team',
    0, 0, 1, N'[]', 1, @By, @Now, @Now);
DECLARE @LpoId int = SCOPE_IDENTITY();

INSERT INTO ProgressItemTypes (LpoId, SortOrder, Code, Width, Height, PerFloor)
SELECT @LpoId, t.SortOrder, t.Code, t.Width, t.Height, t.PerFloor
FROM (VALUES
    (0, N'CW01', 2400, 3300, 1),
    (1, N'CW02', 2400, 3300, 1),
    (2, N'CW03', 2400, 3300, 1),
    (3, N'CW04', 2400, 3300, 1),
    (4, N'CW05', 2400, 3300, 1),
    (5, N'CW06', 2400, 3300, 1),
    (6, N'CW07', 2400, 3300, 1),
    (7, N'CW08', 2400, 3300, 1),
    (8, N'CW09', 2400, 3300, 1),
    (9, N'CW10', 2400, 3300, 1),
    (10, N'CW11', 2400, 3300, 1),
    (11, N'CW12', 2400, 3300, 1),
    (12, N'CW13', 2400, 3300, 1),
    (13, N'CW14', 2400, 3300, 1),
    (14, N'CW15', 2400, 3300, 1),
    (15, N'CW16', 2400, 3300, 1),
    (16, N'CW17', 2400, 3300, 1),
    (17, N'CW18', 2400, 3300, 1),
    (18, N'CW19', 2400, 3300, 1),
    (19, N'CW20', 2400, 3300, 1),
    (20, N'CW21', 2400, 3300, 1),
    (21, N'CW22', 2400, 3300, 1),
    (22, N'CW23', 2400, 3300, 1),
    (23, N'CW24', 2400, 3300, 1),
    (24, N'CW25', 2400, 3300, 1),
    (25, N'CW26', 2400, 3300, 1)
) t (SortOrder, Code, Width, Height, PerFloor);

-- What the claim documents print for the company, client and LPO, from this database.
DECLARE @Parties nvarchar(max) = (
    SELECT s.CompanyName AS companyName, s.Mobile AS companyMobile, s.Email AS companyEmail,
           CONCAT_WS(N', ', NULLIF(LTRIM(RTRIM(s.Address1)), N''), NULLIF(LTRIM(RTRIM(s.Address2)), N'')) AS companyAddress,
           s.Trn AS companyTrn, s.SignerName AS signerName, s.SignerTitle AS signerTitle,
           N'Binghatti Project manager / Site team' AS reviewer, c.Name AS clientName, p.Name AS projectName,
           @LpoNumber AS lpoNumber, N'SLIDING DOOR SHUTTER' AS sectionTitle, N'Installation of Sliding Door Shutter' AS scope
    FROM (SELECT TOP 1 * FROM DocumentSettings ORDER BY Id) s
    CROSS JOIN InvoiceClients c CROSS JOIN SiteProjects p
    WHERE c.Id = @ClientId AND p.Id = @ProjectId
    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES);
IF @Parties IS NULL THROW 50009, 'Document settings were not found. Nothing was changed.', 1;

DECLARE @OctFigures nvarchar(max) = N'{"stage1":{"label":"Alignment of outer frames","weight":15.00,"rate":18.00,"lpoQty":4250.00,"lpoAmount":76500.00,"paidAmount":0.00,"pendingAmount":76500.00,"overallQty":887.04,"previousQty":0.00,"currentQty":887.04,"pendingQty":3362.96,"currentAmount":15966.72},"stage2":{"label":"Installation of shutters with glass","weight":85.00,"rate":102.00,"lpoQty":4250.00,"lpoAmount":433500.00,"paidAmount":0.00,"pendingAmount":433500.00,"overallQty":887.04,"previousQty":0.00,"currentQty":887.04,"pendingQty":3362.96,"currentAmount":90478.08},"totalRate":120.00,"lpoAmount":510000.00,"paidAmount":0.00,"pendingAmount":510000.00,"subTotal":106444.80,"vat":5322.24,"total":111767.04,"alignedUnits":112,"installedUnits":112}';
DECLARE @NovFigures nvarchar(max) = N'{"stage1":{"label":"Alignment of outer frames","weight":15.00,"rate":18.00,"lpoQty":4250.00,"lpoAmount":76500.00,"paidAmount":15966.72,"pendingAmount":60533.28,"overallQty":2851.20,"previousQty":887.04,"currentQty":1964.16,"pendingQty":1398.80,"currentAmount":35354.88},"stage2":{"label":"Installation of shutters with glass","weight":85.00,"rate":102.00,"lpoQty":4250.00,"lpoAmount":433500.00,"paidAmount":90478.08,"pendingAmount":343021.92,"overallQty":2851.20,"previousQty":887.04,"currentQty":1964.16,"pendingQty":1398.80,"currentAmount":200344.32},"totalRate":120.00,"lpoAmount":510000.00,"paidAmount":106444.80,"pendingAmount":403555.20,"subTotal":235699.20,"vat":11784.96,"total":247484.16,"alignedUnits":248,"installedUnits":248}';

-- PI-00001, October 2026: certified and invoiced as INV-00001.
INSERT INTO ProgressClaims (LpoId, Sequence, Status, ClaimDate, ClaimMonth, SnapshotJson, SubmittedUtc, SubmittedBy, PcRef, CertifiedDate,
    CertifiedQty1, CertifiedQty2, CertifiedUtc, CertifiedBy, InvoiceId, CreatedBy, CreatedUtc, UpdatedUtc)
VALUES (@LpoId, 1, N'Certified', '2026-11-06', '2026-10-01', N'{"figures":' + @OctFigures + N',"parties":' + @Parties + N'}', @Now, @By,
    @OctPcRef, @OctCertified, 887.04, 887.04, @Now, @By, @Inv1, @By, @Now, @Now);
DECLARE @Oct int = SCOPE_IDENTITY();

INSERT INTO ProgressClaimLines (ClaimId, SortOrder, Floor, ItemCode, AlignedQty, InstalledQty, Width, Height)
SELECT @Oct, l.SortOrder, l.Floor, l.ItemCode, l.AlignedQty, l.InstalledQty, l.Width, l.Height
FROM (VALUES
    (0, N'Floor 14', N'CW01', 1, 1, 2400, 3300),
    (1, N'Floor 14', N'CW02', 1, 1, 2400, 3300),
    (2, N'Floor 14', N'CW03', 1, 1, 2400, 3300),
    (3, N'Floor 14', N'CW04', 1, 1, 2400, 3300),
    (4, N'Floor 14', N'CW05', 1, 1, 2400, 3300),
    (5, N'Floor 14', N'CW06', 1, 1, 2400, 3300),
    (6, N'Floor 14', N'CW07', 1, 1, 2400, 3300),
    (7, N'Floor 14', N'CW08', 1, 1, 2400, 3300),
    (8, N'Floor 14', N'CW09', 1, 1, 2400, 3300),
    (9, N'Floor 14', N'CW10', 1, 1, 2400, 3300),
    (10, N'Floor 14', N'CW11', 1, 1, 2400, 3300),
    (11, N'Floor 14', N'CW12', 1, 1, 2400, 3300),
    (12, N'Floor 14', N'CW13', 1, 1, 2400, 3300),
    (13, N'Floor 14', N'CW14', 1, 1, 2400, 3300),
    (14, N'Floor 14', N'CW15', 1, 1, 2400, 3300),
    (15, N'Floor 14', N'CW16', 1, 1, 2400, 3300),
    (16, N'Floor 14', N'CW17', 1, 1, 2400, 3300),
    (17, N'Floor 14', N'CW18', 1, 1, 2400, 3300),
    (18, N'Floor 14', N'CW19', 1, 1, 2400, 3300),
    (19, N'Floor 14', N'CW20', 1, 1, 2400, 3300),
    (20, N'Floor 14', N'CW21', 1, 1, 2400, 3300),
    (21, N'Floor 14', N'CW22', 1, 1, 2400, 3300),
    (22, N'Floor 14', N'CW23', 1, 1, 2400, 3300),
    (23, N'Floor 14', N'CW24', 1, 1, 2400, 3300),
    (24, N'Floor 14', N'CW25', 1, 1, 2400, 3300),
    (25, N'Floor 14', N'CW26', 0, 0, 2400, 3300),
    (26, N'Floor 16', N'CW01', 1, 1, 2400, 3300),
    (27, N'Floor 16', N'CW02', 1, 1, 2400, 3300),
    (28, N'Floor 16', N'CW03', 1, 1, 2400, 3300),
    (29, N'Floor 16', N'CW04', 1, 1, 2400, 3300),
    (30, N'Floor 16', N'CW05', 1, 1, 2400, 3300),
    (31, N'Floor 16', N'CW06', 1, 1, 2400, 3300),
    (32, N'Floor 16', N'CW07', 1, 1, 2400, 3300),
    (33, N'Floor 16', N'CW08', 1, 1, 2400, 3300),
    (34, N'Floor 16', N'CW09', 1, 1, 2400, 3300),
    (35, N'Floor 16', N'CW10', 1, 1, 2400, 3300),
    (36, N'Floor 16', N'CW11', 1, 1, 2400, 3300),
    (37, N'Floor 16', N'CW12', 1, 1, 2400, 3300),
    (38, N'Floor 16', N'CW13', 1, 1, 2400, 3300),
    (39, N'Floor 16', N'CW14', 1, 1, 2400, 3300),
    (40, N'Floor 16', N'CW15', 1, 1, 2400, 3300),
    (41, N'Floor 16', N'CW16', 1, 1, 2400, 3300),
    (42, N'Floor 16', N'CW17', 1, 1, 2400, 3300),
    (43, N'Floor 16', N'CW18', 1, 1, 2400, 3300),
    (44, N'Floor 16', N'CW19', 1, 1, 2400, 3300),
    (45, N'Floor 16', N'CW20', 1, 1, 2400, 3300),
    (46, N'Floor 16', N'CW21', 1, 1, 2400, 3300),
    (47, N'Floor 16', N'CW22', 1, 1, 2400, 3300),
    (48, N'Floor 16', N'CW23', 1, 1, 2400, 3300),
    (49, N'Floor 16', N'CW24', 0, 0, 2400, 3300),
    (50, N'Floor 16', N'CW25', 0, 0, 2400, 3300),
    (51, N'Floor 16', N'CW26', 0, 0, 2400, 3300),
    (52, N'Floor 19', N'CW01', 1, 1, 2400, 3300),
    (53, N'Floor 19', N'CW02', 1, 1, 2400, 3300),
    (54, N'Floor 19', N'CW03', 1, 1, 2400, 3300),
    (55, N'Floor 19', N'CW04', 1, 1, 2400, 3300),
    (56, N'Floor 19', N'CW05', 1, 1, 2400, 3300),
    (57, N'Floor 19', N'CW06', 1, 1, 2400, 3300),
    (58, N'Floor 19', N'CW07', 1, 1, 2400, 3300),
    (59, N'Floor 19', N'CW08', 1, 1, 2400, 3300),
    (60, N'Floor 19', N'CW09', 1, 1, 2400, 3300),
    (61, N'Floor 19', N'CW10', 1, 1, 2400, 3300),
    (62, N'Floor 19', N'CW11', 1, 1, 2400, 3300),
    (63, N'Floor 19', N'CW12', 1, 1, 2400, 3300),
    (64, N'Floor 19', N'CW13', 1, 1, 2400, 3300),
    (65, N'Floor 19', N'CW14', 1, 1, 2400, 3300),
    (66, N'Floor 19', N'CW15', 1, 1, 2400, 3300),
    (67, N'Floor 19', N'CW16', 1, 1, 2400, 3300),
    (68, N'Floor 19', N'CW17', 1, 1, 2400, 3300),
    (69, N'Floor 19', N'CW18', 1, 1, 2400, 3300),
    (70, N'Floor 19', N'CW19', 1, 1, 2400, 3300),
    (71, N'Floor 19', N'CW20', 1, 1, 2400, 3300),
    (72, N'Floor 19', N'CW21', 0, 0, 2400, 3300),
    (73, N'Floor 19', N'CW22', 0, 0, 2400, 3300),
    (74, N'Floor 19', N'CW23', 0, 0, 2400, 3300),
    (75, N'Floor 19', N'CW24', 0, 0, 2400, 3300),
    (76, N'Floor 19', N'CW25', 0, 0, 2400, 3300),
    (77, N'Floor 19', N'CW26', 0, 0, 2400, 3300),
    (78, N'Floor 21', N'CW01', 1, 1, 2400, 3300),
    (79, N'Floor 21', N'CW02', 1, 1, 2400, 3300),
    (80, N'Floor 21', N'CW03', 1, 1, 2400, 3300),
    (81, N'Floor 21', N'CW04', 1, 1, 2400, 3300),
    (82, N'Floor 21', N'CW05', 1, 1, 2400, 3300),
    (83, N'Floor 21', N'CW06', 1, 1, 2400, 3300),
    (84, N'Floor 21', N'CW07', 1, 1, 2400, 3300),
    (85, N'Floor 21', N'CW08', 1, 1, 2400, 3300),
    (86, N'Floor 21', N'CW09', 1, 1, 2400, 3300),
    (87, N'Floor 21', N'CW10', 1, 1, 2400, 3300),
    (88, N'Floor 21', N'CW11', 1, 1, 2400, 3300),
    (89, N'Floor 21', N'CW12', 1, 1, 2400, 3300),
    (90, N'Floor 21', N'CW13', 1, 1, 2400, 3300),
    (91, N'Floor 21', N'CW14', 1, 1, 2400, 3300),
    (92, N'Floor 21', N'CW15', 1, 1, 2400, 3300),
    (93, N'Floor 21', N'CW16', 1, 1, 2400, 3300),
    (94, N'Floor 21', N'CW17', 1, 1, 2400, 3300),
    (95, N'Floor 21', N'CW18', 1, 1, 2400, 3300),
    (96, N'Floor 21', N'CW19', 1, 1, 2400, 3300),
    (97, N'Floor 21', N'CW20', 1, 1, 2400, 3300),
    (98, N'Floor 21', N'CW21', 1, 1, 2400, 3300),
    (99, N'Floor 21', N'CW22', 1, 1, 2400, 3300),
    (100, N'Floor 21', N'CW23', 1, 1, 2400, 3300),
    (101, N'Floor 21', N'CW24', 0, 0, 2400, 3300),
    (102, N'Floor 21', N'CW25', 0, 0, 2400, 3300),
    (103, N'Floor 21', N'CW26', 0, 0, 2400, 3300),
    (104, N'Floor 22', N'CW01', 1, 1, 2400, 3300),
    (105, N'Floor 22', N'CW02', 1, 1, 2400, 3300),
    (106, N'Floor 22', N'CW03', 1, 1, 2400, 3300),
    (107, N'Floor 22', N'CW04', 1, 1, 2400, 3300),
    (108, N'Floor 22', N'CW05', 1, 1, 2400, 3300),
    (109, N'Floor 22', N'CW06', 1, 1, 2400, 3300),
    (110, N'Floor 22', N'CW07', 1, 1, 2400, 3300),
    (111, N'Floor 22', N'CW08', 1, 1, 2400, 3300),
    (112, N'Floor 22', N'CW09', 1, 1, 2400, 3300),
    (113, N'Floor 22', N'CW10', 1, 1, 2400, 3300),
    (114, N'Floor 22', N'CW11', 1, 1, 2400, 3300),
    (115, N'Floor 22', N'CW12', 1, 1, 2400, 3300),
    (116, N'Floor 22', N'CW13', 1, 1, 2400, 3300),
    (117, N'Floor 22', N'CW14', 1, 1, 2400, 3300),
    (118, N'Floor 22', N'CW15', 1, 1, 2400, 3300),
    (119, N'Floor 22', N'CW16', 1, 1, 2400, 3300),
    (120, N'Floor 22', N'CW17', 1, 1, 2400, 3300),
    (121, N'Floor 22', N'CW18', 1, 1, 2400, 3300),
    (122, N'Floor 22', N'CW19', 1, 1, 2400, 3300),
    (123, N'Floor 22', N'CW20', 1, 1, 2400, 3300),
    (124, N'Floor 22', N'CW21', 1, 1, 2400, 3300),
    (125, N'Floor 22', N'CW22', 0, 0, 2400, 3300),
    (126, N'Floor 22', N'CW23', 0, 0, 2400, 3300),
    (127, N'Floor 22', N'CW24', 0, 0, 2400, 3300),
    (128, N'Floor 22', N'CW25', 0, 0, 2400, 3300),
    (129, N'Floor 22', N'CW26', 0, 0, 2400, 3300)
) l (SortOrder, Floor, ItemCode, AlignedQty, InstalledQty, Width, Height);

-- PI-00002, November 2026: certified and invoiced as INV-00002.
INSERT INTO ProgressClaims (LpoId, Sequence, Status, ClaimDate, ClaimMonth, SnapshotJson, SubmittedUtc, SubmittedBy, PcRef, CertifiedDate,
    CertifiedQty1, CertifiedQty2, CertifiedUtc, CertifiedBy, InvoiceId, CreatedBy, CreatedUtc, UpdatedUtc)
VALUES (@LpoId, 2, N'Certified', '2026-11-30', '2026-11-01', N'{"figures":' + @NovFigures + N',"parties":' + @Parties + N'}', @Now, @By,
    @NovPcRef, @NovCertified, 1964.16, 1964.16, @Now, @By, @Inv2, @By, @Now, @Now);
DECLARE @Nov int = SCOPE_IDENTITY();

INSERT INTO ProgressClaimLines (ClaimId, SortOrder, Floor, ItemCode, AlignedQty, InstalledQty, Width, Height)
SELECT @Nov, l.SortOrder, l.Floor, l.ItemCode, l.AlignedQty, l.InstalledQty, l.Width, l.Height
FROM (VALUES
    (0, N'Floor 16', N'CW01', 0, 0, 2400, 3300),
    (1, N'Floor 16', N'CW02', 0, 0, 2400, 3300),
    (2, N'Floor 16', N'CW03', 0, 0, 2400, 3300),
    (3, N'Floor 16', N'CW04', 0, 0, 2400, 3300),
    (4, N'Floor 16', N'CW05', 0, 0, 2400, 3300),
    (5, N'Floor 16', N'CW06', 0, 0, 2400, 3300),
    (6, N'Floor 16', N'CW07', 0, 0, 2400, 3300),
    (7, N'Floor 16', N'CW08', 0, 0, 2400, 3300),
    (8, N'Floor 16', N'CW09', 0, 0, 2400, 3300),
    (9, N'Floor 16', N'CW10', 0, 0, 2400, 3300),
    (10, N'Floor 16', N'CW11', 0, 0, 2400, 3300),
    (11, N'Floor 16', N'CW12', 0, 0, 2400, 3300),
    (12, N'Floor 16', N'CW13', 0, 0, 2400, 3300),
    (13, N'Floor 16', N'CW14', 0, 0, 2400, 3300),
    (14, N'Floor 16', N'CW15', 0, 0, 2400, 3300),
    (15, N'Floor 16', N'CW16', 0, 0, 2400, 3300),
    (16, N'Floor 16', N'CW17', 0, 0, 2400, 3300),
    (17, N'Floor 16', N'CW18', 0, 0, 2400, 3300),
    (18, N'Floor 16', N'CW19', 0, 0, 2400, 3300),
    (19, N'Floor 16', N'CW20', 0, 0, 2400, 3300),
    (20, N'Floor 16', N'CW21', 0, 0, 2400, 3300),
    (21, N'Floor 16', N'CW22', 0, 0, 2400, 3300),
    (22, N'Floor 16', N'CW23', 0, 0, 2400, 3300),
    (23, N'Floor 16', N'CW24', 1, 1, 2400, 3300),
    (24, N'Floor 16', N'CW25', 1, 1, 2400, 3300),
    (25, N'Floor 16', N'CW26', 0, 0, 2400, 3300),
    (26, N'Floor 11', N'CW01', 1, 1, 2400, 3300),
    (27, N'Floor 11', N'CW02', 1, 1, 2400, 3300),
    (28, N'Floor 11', N'CW03', 1, 1, 2400, 3300),
    (29, N'Floor 11', N'CW04', 1, 1, 2400, 3300),
    (30, N'Floor 11', N'CW05', 1, 1, 2400, 3300),
    (31, N'Floor 11', N'CW06', 1, 1, 2400, 3300),
    (32, N'Floor 11', N'CW07', 1, 1, 2400, 3300),
    (33, N'Floor 11', N'CW08', 1, 1, 2400, 3300),
    (34, N'Floor 11', N'CW09', 1, 1, 2400, 3300),
    (35, N'Floor 11', N'CW10', 1, 1, 2400, 3300),
    (36, N'Floor 11', N'CW11', 1, 1, 2400, 3300),
    (37, N'Floor 11', N'CW12', 1, 1, 2400, 3300),
    (38, N'Floor 11', N'CW13', 1, 1, 2400, 3300),
    (39, N'Floor 11', N'CW14', 1, 1, 2400, 3300),
    (40, N'Floor 11', N'CW15', 1, 1, 2400, 3300),
    (41, N'Floor 11', N'CW16', 1, 1, 2400, 3300),
    (42, N'Floor 11', N'CW17', 1, 1, 2400, 3300),
    (43, N'Floor 11', N'CW18', 1, 1, 2400, 3300),
    (44, N'Floor 11', N'CW19', 1, 1, 2400, 3300),
    (45, N'Floor 11', N'CW20', 0, 0, 2400, 3300),
    (46, N'Floor 11', N'CW21', 0, 0, 2400, 3300),
    (47, N'Floor 11', N'CW22', 0, 0, 2400, 3300),
    (48, N'Floor 11', N'CW23', 0, 0, 2400, 3300),
    (49, N'Floor 11', N'CW24', 0, 0, 2400, 3300),
    (50, N'Floor 11', N'CW25', 0, 0, 2400, 3300),
    (51, N'Floor 11', N'CW26', 0, 0, 2400, 3300),
    (52, N'Floor 24', N'CW01', 1, 1, 2400, 3300),
    (53, N'Floor 24', N'CW02', 1, 1, 2400, 3300),
    (54, N'Floor 24', N'CW03', 1, 1, 2400, 3300),
    (55, N'Floor 24', N'CW04', 1, 1, 2400, 3300),
    (56, N'Floor 24', N'CW05', 1, 1, 2400, 3300),
    (57, N'Floor 24', N'CW06', 1, 1, 2400, 3300),
    (58, N'Floor 24', N'CW07', 1, 1, 2400, 3300),
    (59, N'Floor 24', N'CW08', 1, 1, 2400, 3300),
    (60, N'Floor 24', N'CW09', 1, 1, 2400, 3300),
    (61, N'Floor 24', N'CW10', 1, 1, 2400, 3300),
    (62, N'Floor 24', N'CW11', 1, 1, 2400, 3300),
    (63, N'Floor 24', N'CW12', 1, 1, 2400, 3300),
    (64, N'Floor 24', N'CW13', 1, 1, 2400, 3300),
    (65, N'Floor 24', N'CW14', 1, 1, 2400, 3300),
    (66, N'Floor 24', N'CW15', 1, 1, 2400, 3300),
    (67, N'Floor 24', N'CW16', 1, 1, 2400, 3300),
    (68, N'Floor 24', N'CW17', 1, 1, 2400, 3300),
    (69, N'Floor 24', N'CW18', 1, 1, 2400, 3300),
    (70, N'Floor 24', N'CW19', 1, 1, 2400, 3300),
    (71, N'Floor 24', N'CW20', 1, 1, 2400, 3300),
    (72, N'Floor 24', N'CW21', 1, 1, 2400, 3300),
    (73, N'Floor 24', N'CW22', 1, 1, 2400, 3300),
    (74, N'Floor 24', N'CW23', 1, 1, 2400, 3300),
    (75, N'Floor 24', N'CW24', 1, 1, 2400, 3300),
    (76, N'Floor 24', N'CW25', 1, 1, 2400, 3300),
    (77, N'Floor 24', N'CW26', 0, 0, 2400, 3300),
    (78, N'Floor 25', N'CW01', 1, 1, 2400, 3300),
    (79, N'Floor 25', N'CW02', 1, 1, 2400, 3300),
    (80, N'Floor 25', N'CW03', 1, 1, 2400, 3300),
    (81, N'Floor 25', N'CW04', 1, 1, 2400, 3300),
    (82, N'Floor 25', N'CW05', 1, 1, 2400, 3300),
    (83, N'Floor 25', N'CW06', 1, 1, 2400, 3300),
    (84, N'Floor 25', N'CW07', 1, 1, 2400, 3300),
    (85, N'Floor 25', N'CW08', 1, 1, 2400, 3300),
    (86, N'Floor 25', N'CW09', 1, 1, 2400, 3300),
    (87, N'Floor 25', N'CW10', 1, 1, 2400, 3300),
    (88, N'Floor 25', N'CW11', 1, 1, 2400, 3300),
    (89, N'Floor 25', N'CW12', 1, 1, 2400, 3300),
    (90, N'Floor 25', N'CW13', 1, 1, 2400, 3300),
    (91, N'Floor 25', N'CW14', 1, 1, 2400, 3300),
    (92, N'Floor 25', N'CW15', 1, 1, 2400, 3300),
    (93, N'Floor 25', N'CW16', 1, 1, 2400, 3300),
    (94, N'Floor 25', N'CW17', 1, 1, 2400, 3300),
    (95, N'Floor 25', N'CW18', 1, 1, 2400, 3300),
    (96, N'Floor 25', N'CW19', 1, 1, 2400, 3300),
    (97, N'Floor 25', N'CW20', 1, 1, 2400, 3300),
    (98, N'Floor 25', N'CW21', 1, 1, 2400, 3300),
    (99, N'Floor 25', N'CW22', 1, 1, 2400, 3300),
    (100, N'Floor 25', N'CW23', 1, 1, 2400, 3300),
    (101, N'Floor 25', N'CW24', 1, 1, 2400, 3300),
    (102, N'Floor 25', N'CW25', 0, 0, 2400, 3300),
    (103, N'Floor 25', N'CW26', 0, 0, 2400, 3300),
    (104, N'Floor 27', N'CW01', 1, 1, 2400, 3300),
    (105, N'Floor 27', N'CW02', 1, 1, 2400, 3300),
    (106, N'Floor 27', N'CW03', 1, 1, 2400, 3300),
    (107, N'Floor 27', N'CW04', 1, 1, 2400, 3300),
    (108, N'Floor 27', N'CW05', 1, 1, 2400, 3300),
    (109, N'Floor 27', N'CW06', 1, 1, 2400, 3300),
    (110, N'Floor 27', N'CW07', 1, 1, 2400, 3300),
    (111, N'Floor 27', N'CW08', 1, 1, 2400, 3300),
    (112, N'Floor 27', N'CW09', 1, 1, 2400, 3300),
    (113, N'Floor 27', N'CW10', 1, 1, 2400, 3300),
    (114, N'Floor 27', N'CW11', 1, 1, 2400, 3300),
    (115, N'Floor 27', N'CW12', 1, 1, 2400, 3300),
    (116, N'Floor 27', N'CW13', 1, 1, 2400, 3300),
    (117, N'Floor 27', N'CW14', 1, 1, 2400, 3300),
    (118, N'Floor 27', N'CW15', 1, 1, 2400, 3300),
    (119, N'Floor 27', N'CW16', 1, 1, 2400, 3300),
    (120, N'Floor 27', N'CW17', 1, 1, 2400, 3300),
    (121, N'Floor 27', N'CW18', 1, 1, 2400, 3300),
    (122, N'Floor 27', N'CW19', 1, 1, 2400, 3300),
    (123, N'Floor 27', N'CW20', 1, 1, 2400, 3300),
    (124, N'Floor 27', N'CW21', 1, 1, 2400, 3300),
    (125, N'Floor 27', N'CW22', 1, 1, 2400, 3300),
    (126, N'Floor 27', N'CW23', 1, 1, 2400, 3300),
    (127, N'Floor 27', N'CW24', 1, 1, 2400, 3300),
    (128, N'Floor 27', N'CW25', 1, 1, 2400, 3300),
    (129, N'Floor 27', N'CW26', 0, 0, 2400, 3300),
    (130, N'Floor 28', N'CW01', 1, 1, 2400, 3300),
    (131, N'Floor 28', N'CW02', 1, 1, 2400, 3300),
    (132, N'Floor 28', N'CW03', 1, 1, 2400, 3300),
    (133, N'Floor 28', N'CW04', 1, 1, 2400, 3300),
    (134, N'Floor 28', N'CW05', 1, 1, 2400, 3300),
    (135, N'Floor 28', N'CW06', 1, 1, 2400, 3300),
    (136, N'Floor 28', N'CW07', 1, 1, 2400, 3300),
    (137, N'Floor 28', N'CW08', 1, 1, 2400, 3300),
    (138, N'Floor 28', N'CW09', 1, 1, 2400, 3300),
    (139, N'Floor 28', N'CW10', 1, 1, 2400, 3300),
    (140, N'Floor 28', N'CW11', 1, 1, 2400, 3300),
    (141, N'Floor 28', N'CW12', 1, 1, 2400, 3300),
    (142, N'Floor 28', N'CW13', 1, 1, 2400, 3300),
    (143, N'Floor 28', N'CW14', 1, 1, 2400, 3300),
    (144, N'Floor 28', N'CW15', 1, 1, 2400, 3300),
    (145, N'Floor 28', N'CW16', 1, 1, 2400, 3300),
    (146, N'Floor 28', N'CW17', 1, 1, 2400, 3300),
    (147, N'Floor 28', N'CW18', 1, 1, 2400, 3300),
    (148, N'Floor 28', N'CW19', 1, 1, 2400, 3300),
    (149, N'Floor 28', N'CW20', 1, 1, 2400, 3300),
    (150, N'Floor 28', N'CW21', 1, 1, 2400, 3300),
    (151, N'Floor 28', N'CW22', 1, 1, 2400, 3300),
    (152, N'Floor 28', N'CW23', 1, 1, 2400, 3300),
    (153, N'Floor 28', N'CW24', 1, 1, 2400, 3300),
    (154, N'Floor 28', N'CW25', 1, 1, 2400, 3300),
    (155, N'Floor 28', N'CW26', 0, 0, 2400, 3300),
    (156, N'Floor P1', N'CW01', 1, 1, 2400, 3300),
    (157, N'Floor P1', N'CW02', 1, 1, 2400, 3300),
    (158, N'Floor P1', N'CW03', 1, 1, 2400, 3300),
    (159, N'Floor P1', N'CW04', 1, 1, 2400, 3300),
    (160, N'Floor P1', N'CW05', 1, 1, 2400, 3300),
    (161, N'Floor P1', N'CW06', 1, 1, 2400, 3300),
    (162, N'Floor P1', N'CW07', 1, 1, 2400, 3300),
    (163, N'Floor P1', N'CW08', 1, 1, 2400, 3300),
    (164, N'Floor P1', N'CW09', 1, 1, 2400, 3300),
    (165, N'Floor P1', N'CW10', 1, 1, 2400, 3300),
    (166, N'Floor P1', N'CW11', 1, 1, 2400, 3300),
    (167, N'Floor P1', N'CW12', 1, 1, 2400, 3300),
    (168, N'Floor P1', N'CW13', 1, 1, 2400, 3300),
    (169, N'Floor P1', N'CW14', 1, 1, 2400, 3300),
    (170, N'Floor P1', N'CW15', 1, 1, 2400, 3300),
    (171, N'Floor P1', N'CW16', 1, 1, 2400, 3300),
    (172, N'Floor P1', N'CW17', 1, 1, 2400, 3300),
    (173, N'Floor P1', N'CW18', 1, 1, 2400, 3300),
    (174, N'Floor P1', N'CW19', 0, 0, 2400, 3300),
    (175, N'Floor P1', N'CW20', 0, 0, 2400, 3300),
    (176, N'Floor P1', N'CW21', 0, 0, 2400, 3300),
    (177, N'Floor P1', N'CW22', 0, 0, 2400, 3300),
    (178, N'Floor P1', N'CW23', 0, 0, 2400, 3300),
    (179, N'Floor P1', N'CW24', 0, 0, 2400, 3300),
    (180, N'Floor P1', N'CW25', 0, 0, 2400, 3300),
    (181, N'Floor P1', N'CW26', 0, 0, 2400, 3300),
    (182, N'Floor P2', N'CW01', 1, 1, 2400, 3300),
    (183, N'Floor P2', N'CW02', 1, 1, 2400, 3300),
    (184, N'Floor P2', N'CW03', 1, 1, 2400, 3300),
    (185, N'Floor P2', N'CW04', 1, 1, 2400, 3300),
    (186, N'Floor P2', N'CW05', 1, 1, 2400, 3300),
    (187, N'Floor P2', N'CW06', 1, 1, 2400, 3300),
    (188, N'Floor P2', N'CW07', 1, 1, 2400, 3300),
    (189, N'Floor P2', N'CW08', 1, 1, 2400, 3300),
    (190, N'Floor P2', N'CW09', 1, 1, 2400, 3300),
    (191, N'Floor P2', N'CW10', 1, 1, 2400, 3300),
    (192, N'Floor P2', N'CW11', 1, 1, 2400, 3300),
    (193, N'Floor P2', N'CW12', 1, 1, 2400, 3300),
    (194, N'Floor P2', N'CW13', 1, 1, 2400, 3300),
    (195, N'Floor P2', N'CW14', 1, 1, 2400, 3300),
    (196, N'Floor P2', N'CW15', 1, 1, 2400, 3300),
    (197, N'Floor P2', N'CW16', 1, 1, 2400, 3300),
    (198, N'Floor P2', N'CW17', 1, 1, 2400, 3300),
    (199, N'Floor P2', N'CW18', 1, 1, 2400, 3300),
    (200, N'Floor P2', N'CW19', 0, 0, 2400, 3300),
    (201, N'Floor P2', N'CW20', 0, 0, 2400, 3300),
    (202, N'Floor P2', N'CW21', 0, 0, 2400, 3300),
    (203, N'Floor P2', N'CW22', 0, 0, 2400, 3300),
    (204, N'Floor P2', N'CW23', 0, 0, 2400, 3300),
    (205, N'Floor P2', N'CW24', 0, 0, 2400, 3300),
    (206, N'Floor P2', N'CW25', 0, 0, 2400, 3300),
    (207, N'Floor P2', N'CW26', 0, 0, 2400, 3300),
    (208, N'Floor 31', N'CW01', 1, 1, 2400, 3300),
    (209, N'Floor 31', N'CW02', 1, 1, 2400, 3300),
    (210, N'Floor 31', N'CW03', 1, 1, 2400, 3300),
    (211, N'Floor 31', N'CW04', 1, 1, 2400, 3300),
    (212, N'Floor 31', N'CW05', 1, 1, 2400, 3300),
    (213, N'Floor 31', N'CW06', 1, 1, 2400, 3300),
    (214, N'Floor 31', N'CW07', 1, 1, 2400, 3300),
    (215, N'Floor 31', N'CW08', 1, 1, 2400, 3300),
    (216, N'Floor 31', N'CW09', 1, 1, 2400, 3300),
    (217, N'Floor 31', N'CW10', 1, 1, 2400, 3300),
    (218, N'Floor 31', N'CW11', 1, 1, 2400, 3300),
    (219, N'Floor 31', N'CW12', 1, 1, 2400, 3300),
    (220, N'Floor 31', N'CW13', 1, 1, 2400, 3300),
    (221, N'Floor 31', N'CW14', 1, 1, 2400, 3300),
    (222, N'Floor 31', N'CW15', 1, 1, 2400, 3300),
    (223, N'Floor 31', N'CW16', 1, 1, 2400, 3300),
    (224, N'Floor 31', N'CW17', 1, 1, 2400, 3300),
    (225, N'Floor 31', N'CW18', 1, 1, 2400, 3300),
    (226, N'Floor 31', N'CW19', 1, 1, 2400, 3300),
    (227, N'Floor 31', N'CW20', 1, 1, 2400, 3300),
    (228, N'Floor 31', N'CW21', 1, 1, 2400, 3300),
    (229, N'Floor 31', N'CW22', 1, 1, 2400, 3300),
    (230, N'Floor 31', N'CW23', 1, 1, 2400, 3300),
    (231, N'Floor 31', N'CW24', 1, 1, 2400, 3300),
    (232, N'Floor 31', N'CW25', 1, 1, 2400, 3300),
    (233, N'Floor 31', N'CW26', 0, 0, 2400, 3300),
    (234, N'Floor 33', N'CW01', 1, 1, 2400, 3300),
    (235, N'Floor 33', N'CW02', 1, 1, 2400, 3300),
    (236, N'Floor 33', N'CW03', 1, 1, 2400, 3300),
    (237, N'Floor 33', N'CW04', 1, 1, 2400, 3300),
    (238, N'Floor 33', N'CW05', 1, 1, 2400, 3300),
    (239, N'Floor 33', N'CW06', 1, 1, 2400, 3300),
    (240, N'Floor 33', N'CW07', 1, 1, 2400, 3300),
    (241, N'Floor 33', N'CW08', 1, 1, 2400, 3300),
    (242, N'Floor 33', N'CW09', 1, 1, 2400, 3300),
    (243, N'Floor 33', N'CW10', 1, 1, 2400, 3300),
    (244, N'Floor 33', N'CW11', 1, 1, 2400, 3300),
    (245, N'Floor 33', N'CW12', 1, 1, 2400, 3300),
    (246, N'Floor 33', N'CW13', 1, 1, 2400, 3300),
    (247, N'Floor 33', N'CW14', 1, 1, 2400, 3300),
    (248, N'Floor 33', N'CW15', 1, 1, 2400, 3300),
    (249, N'Floor 33', N'CW16', 1, 1, 2400, 3300),
    (250, N'Floor 33', N'CW17', 1, 1, 2400, 3300),
    (251, N'Floor 33', N'CW18', 1, 1, 2400, 3300),
    (252, N'Floor 33', N'CW19', 1, 1, 2400, 3300),
    (253, N'Floor 33', N'CW20', 1, 1, 2400, 3300),
    (254, N'Floor 33', N'CW21', 1, 1, 2400, 3300),
    (255, N'Floor 33', N'CW22', 1, 1, 2400, 3300),
    (256, N'Floor 33', N'CW23', 1, 1, 2400, 3300),
    (257, N'Floor 33', N'CW24', 1, 1, 2400, 3300),
    (258, N'Floor 33', N'CW25', 1, 1, 2400, 3300),
    (259, N'Floor 33', N'CW26', 0, 0, 2400, 3300),
    (260, N'Floor 34', N'CW01', 1, 1, 2400, 3300),
    (261, N'Floor 34', N'CW02', 1, 1, 2400, 3300),
    (262, N'Floor 34', N'CW03', 1, 1, 2400, 3300),
    (263, N'Floor 34', N'CW04', 1, 1, 2400, 3300),
    (264, N'Floor 34', N'CW05', 1, 1, 2400, 3300),
    (265, N'Floor 34', N'CW06', 1, 1, 2400, 3300),
    (266, N'Floor 34', N'CW07', 1, 1, 2400, 3300),
    (267, N'Floor 34', N'CW08', 1, 1, 2400, 3300),
    (268, N'Floor 34', N'CW09', 1, 1, 2400, 3300),
    (269, N'Floor 34', N'CW10', 1, 1, 2400, 3300),
    (270, N'Floor 34', N'CW11', 1, 1, 2400, 3300),
    (271, N'Floor 34', N'CW12', 1, 1, 2400, 3300),
    (272, N'Floor 34', N'CW13', 1, 1, 2400, 3300),
    (273, N'Floor 34', N'CW14', 1, 1, 2400, 3300),
    (274, N'Floor 34', N'CW15', 1, 1, 2400, 3300),
    (275, N'Floor 34', N'CW16', 1, 1, 2400, 3300),
    (276, N'Floor 34', N'CW17', 1, 1, 2400, 3300),
    (277, N'Floor 34', N'CW18', 1, 1, 2400, 3300),
    (278, N'Floor 34', N'CW19', 1, 1, 2400, 3300),
    (279, N'Floor 34', N'CW20', 1, 1, 2400, 3300),
    (280, N'Floor 34', N'CW21', 0, 0, 2400, 3300),
    (281, N'Floor 34', N'CW22', 0, 0, 2400, 3300),
    (282, N'Floor 34', N'CW23', 0, 0, 2400, 3300),
    (283, N'Floor 34', N'CW24', 0, 0, 2400, 3300),
    (284, N'Floor 34', N'CW25', 0, 0, 2400, 3300),
    (285, N'Floor 34', N'CW26', 0, 0, 2400, 3300),
    (286, N'Floor 35', N'CW01', 1, 1, 2400, 3300),
    (287, N'Floor 35', N'CW02', 1, 1, 2400, 3300),
    (288, N'Floor 35', N'CW03', 1, 1, 2400, 3300),
    (289, N'Floor 35', N'CW04', 1, 1, 2400, 3300),
    (290, N'Floor 35', N'CW05', 1, 1, 2400, 3300),
    (291, N'Floor 35', N'CW06', 1, 1, 2400, 3300),
    (292, N'Floor 35', N'CW07', 1, 1, 2400, 3300),
    (293, N'Floor 35', N'CW08', 1, 1, 2400, 3300),
    (294, N'Floor 35', N'CW09', 1, 1, 2400, 3300),
    (295, N'Floor 35', N'CW10', 1, 1, 2400, 3300),
    (296, N'Floor 35', N'CW11', 1, 1, 2400, 3300),
    (297, N'Floor 35', N'CW12', 1, 1, 2400, 3300),
    (298, N'Floor 35', N'CW13', 1, 1, 2400, 3300),
    (299, N'Floor 35', N'CW14', 1, 1, 2400, 3300),
    (300, N'Floor 35', N'CW15', 1, 1, 2400, 3300),
    (301, N'Floor 35', N'CW16', 1, 1, 2400, 3300),
    (302, N'Floor 35', N'CW17', 1, 1, 2400, 3300),
    (303, N'Floor 35', N'CW18', 1, 1, 2400, 3300),
    (304, N'Floor 35', N'CW19', 1, 1, 2400, 3300),
    (305, N'Floor 35', N'CW20', 1, 1, 2400, 3300),
    (306, N'Floor 35', N'CW21', 1, 1, 2400, 3300),
    (307, N'Floor 35', N'CW22', 1, 1, 2400, 3300),
    (308, N'Floor 35', N'CW23', 0, 0, 2400, 3300),
    (309, N'Floor 35', N'CW24', 0, 0, 2400, 3300),
    (310, N'Floor 35', N'CW25', 0, 0, 2400, 3300),
    (311, N'Floor 35', N'CW26', 0, 0, 2400, 3300)
) l (SortOrder, Floor, ItemCode, AlignedQty, InstalledQty, Width, Height);

-- Check before keeping it.
IF (SELECT COUNT(*) FROM ProgressItemTypes WHERE LpoId = @LpoId) <> 26
   OR (SELECT COUNT(*) FROM ProgressClaimLines WHERE ClaimId = @Oct) <> 130
   OR (SELECT COUNT(*) FROM ProgressClaimLines WHERE ClaimId = @Nov) <> 312
   OR (SELECT SUM(InstalledQty) FROM ProgressClaimLines WHERE ClaimId = @Oct) <> 112
   OR (SELECT SUM(InstalledQty) FROM ProgressClaimLines WHERE ClaimId = @Nov) <> 248
    THROW 50010, 'The loaded rows did not add up. Nothing was changed.', 1;

SELECT CASE WHEN @DryRun = 1 THEN 'DRY RUN - undone, nothing kept' ELSE 'LOADED' END AS Result,
       l.LpoNumber, cl.Name AS Client, p.Name AS Project, c.Sequence AS Claim, c.Status, c.ClaimMonth, c.PcRef, c.CertifiedDate,
       c.CertifiedQty1 AS CertifiedM2, i.Number AS TaxInvoice, i.SubTotal, i.Total,
       JSON_VALUE(c.SnapshotJson, '$.parties.companyName') AS PrintedCompany
FROM ProgressClaims c
JOIN ProgressLpos l ON l.Id = c.LpoId
JOIN InvoiceClients cl ON cl.Id = l.ClientId
JOIN SiteProjects p ON p.Id = l.ProjectId
JOIN Invoices i ON i.Id = c.InvoiceId
WHERE c.LpoId = @LpoId ORDER BY c.Sequence;

IF @DryRun = 1 ROLLBACK TRANSACTION; ELSE COMMIT TRANSACTION;
