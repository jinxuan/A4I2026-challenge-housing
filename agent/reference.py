"""Snapshot of the 4 bulletin rows and 3 statute rows, copied verbatim from the live tables
a4i_housing.rental_relief_program_bulletins and a4i_housing.municipal_housing_ordinance_statutes
on 2026-12-08 (bq query, no edits). There are only 7 rows; the agent passes them in full.
assemble_brief derives max amounts and income limits from raw_bulletin_text at runtime.
"""

BULLETINS = [{'administering_agency': 'NYC Department of Social Services',
  'bulletin_id': 'BUL-NY-01',
  'intake_url': 'https://access.nyc.gov',
  'program_name': 'NYC Human Resources Administration Emergency Assistance (One Shot Deal)',
  'raw_bulletin_text': 'Clears up to $15,000 in residential rental arrears or Con Edison utility shutoff '
                       'balances for NYC households <=200% of the Federal Poverty Level (FPL) facing an '
                       'unforeseen financial shock.',
  'requires_open_habitability_case': False,
  'residential_tenants_only': True,
  'service_region': 'New York City (5 Boroughs)'},
 {'administering_agency': 'The Legal Aid Society of New York',
  'bulletin_id': 'BUL-NY-02',
  'intake_url': 'https://legalaidnyc.org',
  'program_name': 'NYC Local Law 136 Right to Counsel & HPD Class C Spiegel Defense',
  'raw_bulletin_text': 'Provides free Housing Court defense, rent-impairing violation abatement motions, and '
                       'up to $4,000 in stipulation funds for residential tenants <=200% FPL with an open '
                       'NYC Housing Preservation and Development (HPD) violation.',
  'requires_open_habitability_case': True,
  'residential_tenants_only': True,
  'service_region': 'New York City (5 Boroughs)'},
 {'administering_agency': 'NYC DSS Homebase Network',
  'bulletin_id': 'BUL-NY-03',
  'intake_url': 'https://nyc.gov/site/hra',
  'program_name': 'CityFHEPS Prevention & Housing Court Arrears Pathway',
  'raw_bulletin_text': 'Combines arrears clearance up to $18,000 with ongoing monthly rent supplements for '
                       'NYC residential families <=200% FPL holding a 14-day rent demand or Housing Court '
                       'index number.',
  'requires_open_habitability_case': False,
  'residential_tenants_only': True,
  'service_region': 'New York City (5 Boroughs)'},
 {'administering_agency': 'BronxWorks & RiseBoro Legal Clinic',
  'bulletin_id': 'BUL-NY-04',
  'intake_url': 'https://bronxworks.org',
  'program_name': 'Emergency Repair Program Tenant Stabilization & Escrow Clinic',
  'raw_bulletin_text': 'Assists residential tenants in buildings with open HPD heat, hot-water, lead, or '
                       'mold violations to file HP actions and access up to $5,500 in emergency '
                       'heating/relocation relief.',
  'requires_open_habitability_case': True,
  'residential_tenants_only': True,
  'service_region': 'Bronx & Brooklyn'}]

STATUTES = [{'code_citation': 'NYC Admin. Code § 26-1302 & § 27-2115',
  'jurisdiction': 'New York City',
  'ordinance_title': 'NYC Right to Counsel & Housing Maintenance Code Hazard Classes',
  'raw_statute_text': 'Guarantees free Housing Court counsel for NYC residential households <=200% FPL and '
                      'requires immediate correction (24 hours for Class C heat/hot-water/lead hazards; 30 '
                      'days for Class B mold/leaks).',
  'statute_section_id': 'STAT-NY-01'},
 {'code_citation': 'NY RPAPL § 711(2) & RPL § 235-b',
  'jurisdiction': 'State of New York',
  'ordinance_title': 'New York 14-Day Written Rent Demand & Warranty of Habitability',
  'raw_statute_text': 'Mandates a 14-day written rent demand prior to residential nonpayment filing and '
                      'entitles tenants to statutory rent abatement for conditions dangerous, hazardous, or '
                      'detrimental to life, health, or safety.',
  'statute_section_id': 'STAT-NY-02'},
 {'code_citation': 'NY Social Services Law § 143-b & MDL § 302-a',
  'jurisdiction': 'State of New York',
  'ordinance_title': 'Spiegel Law & Rent-Impairing Violation Complete Defense',
  'raw_statute_text': 'Provides a complete defense against nonpayment eviction where uncorrected official '
                      'hazardous or rent-impairing residential building violations persist.',
  'statute_section_id': 'STAT-NY-03'}]


# Block -> census tract GEOID for every real (non-DECOY) block in a4i_housing.complaints_scored,
# from the list_blocks Toolbox tool on 2026-12-08. Static data; lets extract_intake resolve a block
# to its tract without an extra lookup round.
BLOCK_TRACTS = {'100 Block 53-109 63 Street, New York, NY': '36081026300',
 '100 Block Adrian Avenue, New York, NY': '36061030900',
 '100 Block Avon Place, New York, NY': '36047008500',
 '100 Block Jefferson Avenue, New York, NY': '36047031500',
 '100 Block Marble Hill Avenue, New York, NY': '36061030900',
 '100 Block Seaman Avenue, New York, NY': '36061029300',
 '100 Block West 131 Street, New York, NY': '36061021000',
 '100 Block West 139 Street, New York, NY': '36061021000',
 '1000 Block St Nicholas Avenue, New York, NY': '36061024500',
 '1100 Block Grant Avenue, New York, NY': '36005017500',
 '1100 Block Morris Avenue, New York, NY': '36005017500',
 '1100 Block Myrtle Avenue, New York, NY': '36047026100',
 '1300 Block Bronx River Avenue, New York, NY': '36005006200',
 '1300 Block St Nicholas Avenue, New York, NY': '36061026100',
 '1500 Block Metropolitan Avenue, New York, NY': '36005021001',
 '1600 Block Metropolitan Avenue, New York, NY': '36005021001',
 '1700 Block Bedford Avenue, New York, NY': '36047032500',
 '1700 Block Clay Avenue, New York, NY': '36005038100',
 '1700 Block Union Street, New York, NY': '36047035500',
 '1700 Block Watson Avenue, New York, NY': '36005004200',
 '1800 Block Belmont Avenue, New York, NY': '36005036300',
 '1800 Block Cedar Avenue, New York, NY': '36005020501',
 '1800 Block Mahan Avenue, New York, NY': '36005021002',
 '1900 Block Andrews Avenue South, New York, NY': '36005024100',
 '1900 Block Andrews Avenue, New York, NY': '36005024100',
 '1900 Block Mc Graw Avenue, New York, NY': '36005021002',
 '1900 Block University Avenue, New York, NY': '36005024100',
 '200 Block Audubon Avenue, New York, NY': '36061026100',
 '200 Block Bay 23 Street, New York, NY': '36047038200',
 '200 Block West 137 Street, New York, NY': '36061023000',
 '2000 Block Mc Graw Avenue, New York, NY': '36005021002',
 '2100 Block Barnes Avenue, New York, NY': '36005022800',
 '2100 Block St Raymonds Avenue, New York, NY': '36005021002',
 '2200 Block Gleason Avenue, New York, NY': '36005021002',
 '2200 Block Haviland Avenue, New York, NY': '36005021002',
 '2300 Block Adam C Powell Boulevard, New York, NY': '36061023000',
 '2300 Block University Avenue, New York, NY': '36005025500',
 '2400 Block University Avenue, New York, NY': '36005026300',
 '2500 Block Grand Concourse, New York, NY': '36005026500',
 '2600 Block Sedgwick Avenue, New York, NY': '36005026300',
 '2600 Block Valentine Avenue, New York, NY': '36005040502',
 '2700 Block Creston Avenue, New York, NY': '36005040502',
 '2700 Block Decatur Avenue, New York, NY': '36005040502',
 '2800 Block Grand Concourse, New York, NY': '36005040702',
 '2800 Block University Avenue, New York, NY': '36005026702',
 '2900 Block Frederick Douglass Boulevard, New York, NY': '36005018900',
 '300 Block Gates Avenue, New York, NY': '36047026100',
 '3800 Block Broadway, New York, NY': '36061024500',
 '400 Block East 137 Street, New York, NY': '36005003900',
 '400 Block East 163 Street, New York, NY': '36005014100',
 '400 Block East 84 Street, New York, NY': '36061013800',
 '400 Block New Lots Avenue, New York, NY': '36047110600',
 '500 Block East 138 Street, New York, NY': '36005003900',
 '500 Block West 181 Street, New York, NY': '36061026100',
 '500 Block West 193 Street, New York, NY': '36061027900',
 '600 Block East 233 Street, New York, NY': '36005041900',
 '600 Block Lenox Avenue, New York, NY': '36061023000',
 '600 Block Nostrand Avenue, New York, NY': '36047031500',
 '600 Block Prospect Avenue, New York, NY': '36005007900',
 '600 Block St Nicholas Avenue, New York, NY': '36061023000',
 '600 Block West 189 Street, New York, NY': '36061027900',
 '700 Block Brook Avenue, New York, NY': '36005006900',
 '700 Block East 134 Street, New York, NY': '36005003900',
 '900 Block St Nicholas Avenue, New York, NY': '36061024500',
 '900 Block Underhill Avenue, New York, NY': '36005004200'}
