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
