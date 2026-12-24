# Fare model v2 — review before activation

All fleet categories use the same calculation; the values below are proposed starting tariffs, not observed market prices or statutory fares.

| Fleet | Base (₹) | Included km | Extra ₹/km | Estimated travel ₹/min |
|---|---:|---:|---:|---:|
| Scooty | 20 | 1 | 7 | 0.50 |
| Bike | 25 | 1 | 8 | 0.50 |
| Auto | 35 | 2 | 11.50 | 0.75 |
| Toto / E-rickshaw | 10 | 1.5 | 8 | 0.50 |
| Mini | 55 | 3 | 13.50 | 0.75 |
| Car | 75 | 3 | 16.50 | 1.00 |
| Priority | 110 | 3 | 21 | 1.25 |
| Loading | 110 | 3 | 20 | 1.25 |
| Truck | 160 | 5 | 26 | 1.50 |
| Intercity | 250 | 10 | 14 | 0.50 |

- F = B + max(0, D − included km) × distance rate + estimated route minutes × time rate.
- Transport subtotal = F × demand multiplier (default 1) + applicable additional waiting charge. Prior cancellation debt is not a new transport charge.
- Platform fee = transport subtotal × 5%; transport GST = transport subtotal × 5%; platform GST = platform fee × 18%.
- Each charge is rounded to paise. The current whole-rupee checkout rounding is preserved and disclosed as a separate adjustment. Booking creation re-quotes on the server and rejects a changed total; actual traffic after acceptance does not automatically change the agreed fare.
- Coupons remain limited to the eligible platform-fee revenue and cannot offset booked tax or vendor net. Student/referral and dues rules remain separate.
- New bookings save all components of the accepted quote and use the existing transactional vendor settlement snapshot (including the existing **separate 10% vendor commission**, not a new rider fee). Old bookings retain their stored split and price. On a cash ride, remittance is the actual collected amount less vendor net; on an online ride, the vendor receives the recorded net.
- Existing DB overrides for base and per-km rates are kept except Toto's explicitly requested new ₹10 base; subsequent admin edits override that via a versioned field. Legacy fixed-rupee platform fees, old combined tax rates and zero time-rate fields are not reused. Admins can edit the new rates.
- Printed receipts use only stored charges and do not pretend to be verified GST e-invoices; historical prices are never synthesized from today's tariff. 

**Example — Toto, 5 km, 12 minutes, no surge or discounts**: ₹10 + (3.5 × ₹8) + (12 × ₹0.50) = ₹44 transport. Platform fee ₹2.20; transport GST ₹2.20; platform GST ₹0.40; ₹48.80 before final ₹0.20 rounding; ₹49 payable. Vendor commission is separately applied in settlement. 

The proposed tax configuration is not a legal determination. Before collecting live fares, confirm that the passenger and goods-transport tax classifications, platform service GST, invoicing details, discount treatment and vendor commission are appropriate for the actual registered entity and service. In particular goods transport and passenger transport may have different GST treatment. Deploy only after review and explicit approval.
