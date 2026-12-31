import mongoose, { Schema } from "mongoose";
import { IOperator, OperatorType, type OrganizationType, type VerificationStatus } from "./operator.interface.js";


const operatorSchema = new  Schema<IOperator>(

   { userId:{
    type: Schema.Types.ObjectId,
    ref: "User",
    required:true,
    unique:true,

    },

     operatorType: {
      type: String,
      enum: ["Doctor", "Clinic"] satisfies OperatorType[],
      required: [true, "Operator type is required"],
    }, 

    name:{
        type:String,
        required:true,
        trim:true,
    },
    email:{
        type:String,
        required:true,
        unique:true,
        trim:true,
    },
    phone:{
        type:String,
        required:true,
        unique:true,
        trim:true,
    },
    profileImage:{
        type:String,
        default:"",
    }, 
    bio:{
        type:String,
        default:"",
    },
    address:{
        type:String,
        default:"",
},
city:{
    type:String,
    required:true,
    
},

country:{
    type:String,
    required:true,
    default:"Bangladesh",
   }, 

department: {
    type: Schema.Types.ObjectId,
    ref: "Department",
    default: null,
    index: true,
   },

branch: {
    type: Schema.Types.ObjectId,
    ref: "Branch",
    default: null,
    index: true,
   },

//    Doctor fields
   specialization:{
    type:String,
     required: function (this: IOperator) {
        return this.operatorType === "Doctor";
      },
   },

   qualification: {
    type: String,
    trim: true,
    default: "",
   },

  

   experience:{
    type:Number,
    min: 0,
      required: function (this: IOperator) {
        return this.operatorType === "Doctor";
      },
   }, 
   consultationFee:{
    type:Number,
    min: 0,
      required: function (this: IOperator) {
        return this.operatorType === "Doctor";
      },
   }, 
   
   // Clinic fields
   clinicName:{
    type:String,
    required: function (this: IOperator) {
        return this.operatorType === "Clinic";
      },
   },

   // Backward-compatible subtype for organizations (`operatorType === "Clinic"`).
   organizationType: {
     type: String,
     enum: ["Clinic", "Hospital"] satisfies OrganizationType[],
     default: "Clinic",
     index: true,
   },

   services:{
    type:[String],
    default: [],
   }, 
   modes:{
    type:[String],
    default: ["In-Person", "Online"],
   },
   openHours:{
    type:String,
    default:"",
   }, 
   closeHours:{
    type:String,
    default:"",
   },

  // Verification — previously commented out; now active and extended.
   registrationNumber: {
     type: String,
     trim: true,
     default: "",
   },

   verificationDocument: {
     type: String,
     default: "",
   },

   verificationStatus: {
     type: String,
     enum: ["Pending", "Approved", "Rejected"] satisfies VerificationStatus[],
     default: "Pending",
     index: true,
   },

   rejectionReason: {
     type: String,
     default: "",
   },

   isVerified: {
     type: Boolean,
     default: false,
   },

   isActive: {
     type: Boolean,
     default: true,
   },

   ratingAverage: {
     type: Number,
     default: 0,
     min: 0,
     max: 5,
   },

   ratingCount: {
     type: Number,
     default: 0,
     min: 0,
   },
  




} ,

{timestamps:true}

) 

// Indexes for Challenge 4 (compound search) and the verification queue.
// (`userId`, `email` and `phone` are already unique on their field definitions.)
operatorSchema.index({ department: 1, consultationFee: 1 });
operatorSchema.index({ isVerified: 1, operatorType: 1, department: 1 });
operatorSchema.index({ city: 1, country: 1 });
operatorSchema.index({ verificationStatus: 1, createdAt: -1 });
operatorSchema.index({ name: "text", specialization: "text", bio: "text" });

export const Operator = mongoose.models.Operator || mongoose.model<IOperator>("Operator", operatorSchema);


