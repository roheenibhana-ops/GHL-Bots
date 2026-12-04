-- What happened when the report was sent to the customer: { at, how: ["text: sent to ...", "email: sent to ..."] }.
alter table report_cards add column if not exists sent jsonb;
