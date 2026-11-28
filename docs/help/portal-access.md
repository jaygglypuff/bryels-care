---
key: sales.portal_access
title: Give a customer access to the customer portal
version: 1
updated_at: 2026-11-28
sop: SOP to be written by the sales lead and the site manager (ADR-139, ADR-071)
---

The customer portal lets the people of a customer order at their agreed prices, follow their orders and get their papers (delivery receipts, invoices, the statement of account). You give the access on the **customer's page**, in the box **Customer portal (online ordering)**.

## Who does what

- **Site manager** and **system administrator**: turn the portal on, invite people, send a new link, suspend, unlock, pause the whole customer (`sales.portal_user.admin`). Every change asks for your password again.
- **Sales**: see who has access, and choose which products the customer may order (`sales.portal_catalog.admin`). Ask the site manager to invite people.
- **Owner**: sees who has access; with the owner override on (Settings, ADR-091) the owner can also do what the site manager does.
- **Auditor**: sees who has access.

## Before you start

The customer needs **approved prices** (Sales › Price lists): the portal only offers products with an approved price for that customer. Minimum orders and lead times come from the customer's requirements.

## Turn the portal on

1. Open **Sales › Customers** and the customer. Scroll to **Customer portal (online ordering)**.
2. Choose the site that sends their orders and what they may order. Tap **Turn on the customer portal**.
3. Confirm your password if asked.

## Invite a person

1. In the same box, tap **Invite a person of this customer**.
2. Type their email and name. Choose **Order and view (Buyer)** or **View only (Viewer)**.
3. Tap **Send invitation**. The person gets an email with a link (it works once, for 3 days).
4. No email set up (or the demo)? The screen shows the link. Send it to the person yourself, for example by message.
5. They open the link, choose a password, and sign in at **Customer sign-in** (the link on the staff sign-in page, or `/portal/sign-in`).

A staff email can never be a customer account. One email belongs to one customer only.

## See who has access

The box lists each person: name, email, Buyer or Viewer, **Invited** / **Active** / **Locked** / **Suspended**, the last sign-in and whether they are signed in now.

## When something goes wrong

- **The link expired or got lost**: tap **Send a new link** next to the person. The old link stops working.
- **Locked after 5 wrong passwords**: tap **Unlock**.
- **Forgot the password**: tap **Send a password link** next to the person. Their old password stops working at once and they are signed out; the new link (once, 3 days) lets them choose a new one. (There is no "forgot password" button for customers yet, A-W4E-07.)
- **Lost the phone with the sign-in code**: tap **Switch off the sign-in code** with a reason.
- **Someone left the customer's company**: tap **Suspend** with a reason. They are signed out at once.
- **Stop the whole customer for now** (for example a dispute): **Pause portal access** with a reason. Everyone of that customer is signed out; **Resume** turns it on again.

## What customers never see

Internal notes, other customers, stock, places in the warehouse, batch records, tests, costs, suppliers, staff names. Their orders still go through the same credit and approval checks as orders you enter.

## In the demo

Isla Spa Supplies (Marco Tan, Buyer; Lorna Cruz, Viewer; Ivy Garcia, invited) and Luntian Wellness Stores (Bea Ramos, Buyer; Tess Aquino, Viewer). Password demo1234. On the sign-in page: **Try the demo › Customer portal**, or **Customer sign-in › Try the demo**. Sign in as Dino (site manager) to invite or send Ivy a new link.
