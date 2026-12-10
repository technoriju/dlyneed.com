/** Shape of Order.addressSnapshot (a copy of the address at order time). */
export interface AddressSnapshot {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  type?: string;
}
